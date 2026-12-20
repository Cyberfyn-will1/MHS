"""
Mengo Hub database administrator.

Author : Newton Paul
Project: Mengo Hub School (MHS)
Created: 2026-12-09
Purpose: One menu for the database jobs a school ICT officer needs: create a
         database, create or rotate the application user, grant permissions,
         inspect tables and indexes, and export a copy for local use.

Run:
    venv\\Scripts\\python.exe scripts\\database_admin.py

The tool never prints a password unless you ask it to write the credentials
file, and that file is created with owner-only permissions where Windows allows
it. Every identifier is quoted, so a name with a space cannot break the SQL.
"""

from __future__ import annotations

import getpass
import os
import re
import secrets
import shutil
import subprocess
import sys
from datetime import datetime
from pathlib import Path
from urllib.parse import quote, urlsplit

import psycopg2
from psycopg2 import sql

BASE = Path(__file__).resolve().parent.parent
BACKUPS = BASE / "backups"

sys.path.insert(0, str(BASE))


# ---------------------------------------------------------------------------
# helpers
# ---------------------------------------------------------------------------
def ask(prompt: str, default: str | None = None) -> str:
    suffix = f" [{default}]" if default else ""
    value = input(f"{prompt}{suffix}: ").strip()
    return value or (default or "")


def slugify(name: str) -> str:
    slug = re.sub(r"[^a-zA-Z0-9_]", "_", name.lower()).strip("_")
    return re.sub(r"_{2,}", "_", slug)


def project_dsn() -> str:
    """The connection string the application uses (.env), if present."""
    try:
        from mhs.config import get_config

        return get_config().DATABASE_URL
    except Exception:
        return os.getenv("DATABASE_URL", "")


def connect(dsn: str, database: str | None = None):
    """Open a connection, optionally to a different database on the same server."""
    parts = urlsplit(dsn)
    if not parts.hostname:
        raise SystemExit("DATABASE_URL is not in the expected postgresql:// form.")

    password = parts.password
    if not password:
        password = getpass.getpass(f"Password for {parts.username}@{parts.hostname}: ")

    return psycopg2.connect(
        host=parts.hostname,
        port=parts.port or 5432,
        user=parts.username or "postgres",
        password=password,
        dbname=database or (parts.path or "/postgres").lstrip("/") or "postgres",
        connect_timeout=8,
    )


def admin_connection():
    dsn = project_dsn()
    if not dsn:
        raise SystemExit("No DATABASE_URL. Create .env first, or export DATABASE_URL.")
    parts = urlsplit(dsn)
    print(f"Server  : {parts.hostname}:{parts.port or 5432}")
    print(f"Account : {parts.username}")
    database = parts.path.lstrip("/") or "postgres"
    return connect(dsn, "postgres" if database != "postgres" else None)


def pause() -> None:
    input("\nPress Enter to return to the menu…")


def header(title: str) -> None:
    print("\n" + "=" * 62)
    print(f"  {title}")
    print("=" * 62)


# ---------------------------------------------------------------------------
# menu actions
# ---------------------------------------------------------------------------
def action_status() -> None:
    header("Status")
    with admin_connection() as conn, conn.cursor() as cur:
        conn.autocommit = True
        cur.execute("SELECT version()")
        print(cur.fetchone()[0].split(",")[0])
        cur.execute(
            """
            SELECT datname, pg_size_pretty(pg_database_size(datname)) AS size
              FROM pg_database
             WHERE datistemplate = false
             ORDER BY datname
            """
        )
        print("\nDatabases")
        for name, size in cur.fetchall():
            print(f"  - {name:<32} {size}")

        cur.execute("SELECT rolname, rolsuper, rolcanlogin FROM pg_roles WHERE rolcanlogin ORDER BY rolname")
        print("\nLogin roles")
        for name, is_super, can_login in cur.fetchall():
            flag = "superuser" if is_super else "login"
            print(f"  - {name:<32} {flag}")


def action_create_database() -> None:
    header("Create a database")
    name = ask("New database name", "mengo_hub")
    db_name = slugify(name)
    owner = ask("Owner role (leave blank for the project user)", "")
    if owner:
        owner = slugify(owner)

    with admin_connection() as conn, conn.cursor() as cur:
        conn.autocommit = True
        cur.execute("SELECT 1 FROM pg_database WHERE datname = %s", (db_name,))
        if cur.fetchone():
            print(f"Database {db_name} already exists. Nothing changed.")
            return pause()
        if owner:
            cur.execute("SELECT 1 FROM pg_roles WHERE rolname = %s", (owner,))
            if not cur.fetchone():
                raise SystemExit(f"Role {owner} does not exist. Create it first.")
            cur.execute(sql.SQL("CREATE DATABASE {} OWNER {}").format(
                sql.Identifier(db_name), sql.Identifier(owner)))
        else:
            cur.execute(sql.SQL("CREATE DATABASE {}").format(sql.Identifier(db_name)))
    print(f"Created database {db_name}.")
    pause()


def action_create_user() -> None:
    header("Create or rotate an application user")
    name = ask("Project name", "mengo_hub")
    role = slugify(ask("Role name", f"{slugify(name)}_user"))
    print("A strong password is generated. It is shown once, at the end.")
    password = secrets.token_urlsafe(24)

    with admin_connection() as conn, conn.cursor() as cur:
        conn.autocommit = True
        cur.execute("SELECT 1 FROM pg_roles WHERE rolname = %s", (role,))
        if cur.fetchone():
            cur.execute(
                sql.SQL("ALTER ROLE {} WITH LOGIN PASSWORD {}").format(
                    sql.Identifier(role), sql.Literal(password))
            )
            print(f"Rotated the password for {role}.")
        else:
            cur.execute(
                sql.SQL("CREATE ROLE {} WITH LOGIN PASSWORD {}").format(
                    sql.Identifier(role), sql.Literal(password))
            )
            print(f"Created role {role}.")

    print(f"\n  role     : {role}")
    print(f"  password : {password}")
    print("  Copy it now. It is not stored by this tool unless you write the credentials file.")
    pause()


def action_grant() -> None:
    header("Grant permissions")
    database = ask("Database", "mengo_hub")
    role = slugify(ask("Role to grant"))
    level = ask("Level: read-only / read-write / owner", "read-write").lower()

    with admin_connection() as conn, conn.cursor() as cur:
        conn.autocommit = True
        cur.execute("SELECT 1 FROM pg_roles WHERE rolname = %s", (role,))
        if not cur.fetchone():
            raise SystemExit(f"Role {role} does not exist.")
        cur.execute(sql.SQL("GRANT CONNECT ON DATABASE {} TO {}").format(
            sql.Identifier(database), sql.Identifier(role)))
        if level.startswith("read-write"):
            cur.execute(sql.SQL("GRANT USAGE, CREATE ON SCHEMA public TO {}").format(sql.Identifier(role)))
            cur.execute(sql.SQL(
                "GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO {}"
            ).format(sql.Identifier(role)))
            cur.execute(sql.SQL("GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO {}").format(
                sql.Identifier(role)))
        elif level.startswith("read"):
            cur.execute(sql.SQL("GRANT USAGE ON SCHEMA public TO {}").format(sql.Identifier(role)))
            cur.execute(sql.SQL("GRANT SELECT ON ALL TABLES IN SCHEMA public TO {}").format(
                sql.Identifier(role)))
            cur.execute(sql.SQL(
                "ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT ON TABLES TO {}"
            ).format(sql.Identifier(role)))

    print(f"Granted {level} access on {database} to {role}.")
    pause()


def action_inspect() -> None:
    header("Tables and indexes")
    dsn = project_dsn()
    with connect(dsn) as conn, conn.cursor() as cur:
        cur.execute(
            """
            SELECT relname, n_live_tup, pg_size_pretty(pg_total_relation_size(relid))
              FROM pg_stat_user_tables
             ORDER BY pg_total_relation_size(relid) DESC
             LIMIT 15
            """
        )
        print(f"{'Table':<34}{'Rows':>10}  Size")
        for name, rows, size in cur.fetchall():
            print(f"  {name:<32}{rows:>10}  {size}")

        cur.execute(
            """
            SELECT tablename, indexrelname
              FROM pg_stat_user_indexes
             WHERE idx_scan < 25 AND indexrelname NOT LIKE '%pkey'
             ORDER BY idx_scan
             LIMIT 10
            """
        )
        cold = cur.fetchall()
        if cold:
            print("\nIndexes with few scans (review, do not delete blindly)")
            for table, index in cold:
                print(f"  - {table}.{index}")

        cur.execute("SELECT COUNT(*) FROM pg_stat_user_indexes")
        print(f"\nIndexes in public schema: {cur.fetchone()[0]}")
    pause()


def _pg_tool(name: str) -> str | None:
    """Find pg_dump / psql on PATH or beside the PostgreSQL install."""
    found = shutil.which(name)
    if found:
        return found
    for candidate in sorted(Path("C:/Program Files/PostgreSQL").glob(f"*/bin/{name}.exe"), reverse=True):
        return str(candidate)
    return None


def action_export() -> None:
    header("Export the database for local use")
    dsn = project_dsn()
    parts = urlsplit(dsn)
    database = parts.path.lstrip("/") or "mengo_hub"
    BACKUPS.mkdir(exist_ok=True)
    stamp = datetime.now().strftime("%Y%m%d-%H%M")
    target = BACKUPS / f"{database}-{stamp}.sql"

    tool = _pg_tool("pg_dump")
    if not tool:
        print("pg_dump was not found. Install the PostgreSQL client tools, or add")
        print("C:\\Program Files\\PostgreSQL\\<version>\\bin to PATH, then try again.")
        return pause()

    password = parts.password or getpass.getpass("Database password: ")
    env = dict(os.environ, PGPASSWORD=password)
    print(f"Writing {target.relative_to(BASE)} …")
    result = subprocess.run(
        [tool, "--no-owner", "--no-privileges", "-h", parts.hostname or "127.0.0.1",
         "-p", str(parts.port or 5432), "-U", parts.username or "postgres",
         "-d", database, "-f", str(target)],
        env=env, capture_output=True, text=True,
    )
    if result.returncode != 0:
        print("Export failed:")
        print(result.stderr.strip()[:600])
        return pause()
    print(f"Export ready: {target.relative_to(BASE)}  ({target.stat().st_size // 1024} KB)")
    print("Restore on another computer with:  psql -U postgres -d mengo_hub -f <file>")
    pause()


def action_restore() -> None:
    header("Restore an export")
    print("This replaces data in the target database. A backup first is wise.")
    if ask("Type RESTORE to continue", "no").upper() != "RESTORE":
        print("Cancelled.")
        return pause()

    BACKUPS.mkdir(exist_ok=True)
    files = sorted(BACKUPS.glob("*.sql"))
    if not files:
        print("No .sql files in backups/.")
        return pause()
    for i, path in enumerate(files, 1):
        print(f"  {i}. {path.name}")
    choice = ask("File number", "1")
    try:
        target = files[int(choice) - 1]
    except (ValueError, IndexError):
        print("Not a valid choice.")
        return pause()

    tool = _pg_tool("psql")
    if not tool:
        print("psql was not found. Add the PostgreSQL bin folder to PATH.")
        return pause()

    dsn = project_dsn()
    parts = urlsplit(dsn)
    password = parts.password or getpass.getpass("Database password: ")
    print(f"Restoring {target.name} …")
    result = subprocess.run(
        [tool, "-h", parts.hostname or "127.0.0.1", "-p", str(parts.port or 5432),
         "-U", parts.username or "postgres", "-d", parts.path.lstrip("/") or "mengo_hub",
         "-f", str(target)],
        env=dict(os.environ, PGPASSWORD=password), capture_output=True, text=True,
    )
    if result.returncode != 0:
        print("Restore reported problems:")
        print(result.stderr.strip()[:600])
    else:
        print("Restore finished.")
    pause()


def action_credentials() -> None:
    header("Write connection details")
    target = BASE / ".env.database"
    if target.exists() and ask("Overwrite .env.database? (yes/no)", "no").lower() not in ("yes", "y"):
        print("Kept the existing file.")
        return pause()

    dsn = project_dsn()
    parts = urlsplit(dsn)
    if not parts.password:
        print("The project URL has no password, so nothing was written.")
        print("Set DATABASE_URL with the password, or create the role first.")
        return pause()

    contents = (
        "# Generated by scripts/database_admin.py. Keep private. Never commit.\n"
        f"DB_HOST={parts.hostname}\n"
        f"DB_PORT={parts.port or 5432}\n"
        f"DB_NAME={parts.path.lstrip('/')}\n"
        f"DB_USER={parts.username}\n"
        f"DB_PASSWORD={quote(parts.password, safe='')}\n\n"
        f"DATABASE_URL={dsn}\n"
    )
    target.write_text(contents, encoding="utf-8")
    try:
        os.chmod(target, 0o600)
    except OSError:
        pass
    print(f"Written: {target.relative_to(BASE)}")
    print("Add .env.database to .gitignore if it is not there already.")
    pause()


def action_test() -> None:
    header("Test a connection")
    url = ask("Connection URL", project_dsn() or "postgresql://user:pass@127.0.0.1:5432/mengo_hub")
    try:
        with connect(url) as conn, conn.cursor() as cur:
            cur.execute("SELECT current_database(), current_user, now()")
            db, user, now = cur.fetchone()
        print(f"Connected to {db} as {user} at {now:%Y-%m-%d %H:%M}.")
    except Exception as exc:
        print(f"Failed: {exc}")
    pause()


MENU = """
  Mengo Hub database administrator
  -------------------------------
  1. Status: server, databases and login roles
  2. Create a database
  3. Create or rotate an application user
  4. Grant permissions on a database
  5. Tables, sizes and index report
  6. Export a database for local use
  7. Restore an export
  8. Write .env.database credentials
  9. Test a connection URL
  0. Exit
"""

ACTIONS = {
    "1": action_status,
    "2": action_create_database,
    "3": action_create_user,
    "4": action_grant,
    "5": action_inspect,
    "6": action_export,
    "7": action_restore,
    "8": action_credentials,
    "9": action_test,
}


def main() -> None:
    print(MENU)
    while True:
        choice = input("Choose a number: ").strip()
        if choice in ("0", "q", "quit"):
            print("Bye.")
            return
        action = ACTIONS.get(choice)
        if not action:
            print("Not an option. Choose 0-9.")
            continue
        try:
            action()
        except KeyboardInterrupt:
            print("\nCancelled.")
        except SystemExit as exc:
            print(f"Stopped: {exc}")
        except Exception as exc:  # keep the menu alive on any database error
            print(f"Error: {exc}")
        print(MENU)


if __name__ == "__main__":
    main()
