"""
PostgreSQL access layer.

Author : Newton Paul
Project: Mengo Hub School (MHS)
Created: 2026-12-05
Purpose: A small, safe database layer built on a connection pool.

Why a pool? Opening a new PostgreSQL connection costs several milliseconds and
a file descriptor. Under load (thousands of concurrent visitors) that alone
would sink the server, so every request borrows a ready connection instead.

The pool is a bounded queue of live connections. It is deliberately simple:
  * `acquire()` takes a free connection or waits briefly for one,
  * `release()` hands it back, replacing it if it broke,
  * the queue itself guarantees that no connection is ever handed to two
    requests at the same time.

Usage:
    from mhs.db import query, query_one, execute, connection

    rows = query("SELECT id, username FROM students ORDER BY lower(fullname)")
    row  = query_one("SELECT * FROM students WHERE username = %s", (name,))
    execute("UPDATE students SET login_attempts = 0 WHERE id = %s", (uid,))

Always pass values as parameters (%s placeholders). The helpers never build
SQL from user input, which is what keeps SQL injection out.
"""

from __future__ import annotations

import queue
import threading
import time
from contextlib import contextmanager
from typing import Any, Iterator, Sequence

import psycopg2
import psycopg2.extras

from .config import BASE_DIR, get_config
from .logging_setup import get_logger

log = get_logger("mhs.db")


class ConnectionPool:
    """
    A fixed-size pool of PostgreSQL connections.

    Implementation note: psycopg2's own ThreadedConnectionPool keys connections
    by thread id. On a server with a fixed worker thread pool that can hand the
    same key to a second borrow and silently lose the first connection, which
    shows up as "pool exhausted" while the database reports only a few
    connections. A plain queue avoids that class of bug entirely.
    """

    def __init__(self, minconn: int, maxconn: int, dsn: str, options: str) -> None:
        self.dsn = dsn
        self.options = options
        self.minconn = minconn
        self.maxconn = maxconn
        self._idle: queue.LifoQueue = queue.LifoQueue(maxconn)
        self._lock = threading.Lock()
        self._created = 0
        self._opened = 0
        for _ in range(minconn):
            self._idle.put(self._connect())
            self._created += 1

    def _connect(self):
        connection = psycopg2.connect(
            self.dsn,
            options=self.options,
            cursor_factory=psycopg2.extras.RealDictCursor,
            connect_timeout=5,
        )
        self._opened += 1
        return connection

    def acquire(self, timeout: float = 5.0):
        """Borrow a connection, waiting up to `timeout` seconds."""
        try:
            return self._idle.get_nowait()
        except queue.Empty:
            pass

        create = False
        with self._lock:
            if self._created < self.maxconn:
                self._created += 1
                create = True

        if create:
            try:
                return self._connect()
            except Exception:
                with self._lock:
                    self._created -= 1
                raise

        try:
            return self._idle.get(timeout=timeout)
        except queue.Empty as exc:
            raise RuntimeError("Database pool exhausted") from exc

    def release(self, connection) -> None:
        """Return a connection, discarding it if it is broken."""
        if connection is None:
            return
        if connection.closed:
            with self._lock:
                self._created -= 1
            return
        try:
            # Clear any half-finished transaction before reuse.
            connection.rollback()
        except Exception:
            try:
                connection.close()
            except Exception:
                pass
            with self._lock:
                self._created -= 1
            return
        self._idle.put(connection)

    def close_all(self) -> None:
        """Close every idle connection (used on shutdown)."""
        while True:
            try:
                self._idle.get_nowait().close()
            except queue.Empty:
                break
        with self._lock:
            self._created = 0

    def stats(self) -> dict:
        idle = self._idle.qsize()
        return {
            "max": self.maxconn,
            "created": self._created,
            "idle": idle,
            "in_use": max(0, self._created - idle),
            "opened_total": self._opened,
        }


_pool: ConnectionPool | None = None
_pool_pid: int | None = None
_pool_lock = threading.Lock()


def get_pool() -> ConnectionPool:
    """
    Return this process's pool, creating it on first use.

    The pid check matters because production servers fork worker processes;
    a child must never reuse its parent's sockets.
    """
    global _pool, _pool_pid
    import os

    if _pool is None or _pool_pid != os.getpid():
        with _pool_lock:
            if _pool is None or _pool_pid != os.getpid():
                cfg = get_config()
                # UTC everywhere keeps Python timestamps and SQL now() in step.
                options = (
                    f"-c statement_timeout={cfg.DB_STATEMENT_TIMEOUT_MS} "
                    "-c timezone=UTC -c application_name=mhs"
                )
                _pool = ConnectionPool(
                    cfg.DB_POOL_MIN, cfg.DB_POOL_MAX, cfg.DATABASE_URL, options
                )
                _pool_pid = os.getpid()
                log.info(
                    "Database pool ready (min=%s max=%s)",
                    cfg.DB_POOL_MIN,
                    cfg.DB_POOL_MAX,
                )
    return _pool


@contextmanager
def connection() -> Iterator[psycopg2.extensions.connection]:
    """
    Borrow a connection for one unit of work.

    Committed on success, rolled back on error, always returned to the pool.
    """
    pool = get_pool()
    conn = pool.acquire(timeout=get_config().DB_POOL_WAIT_SECONDS)
    try:
        yield conn
        conn.commit()
    except Exception:
        try:
            conn.rollback()
        except Exception:
            pass
        raise
    finally:
        pool.release(conn)


def query(sql: str, params: Sequence[Any] | None = None) -> list[dict]:
    """Run a SELECT and return every row as a dictionary."""
    with connection() as conn:
        with conn.cursor() as cur:
            cur.execute(sql, params or ())
            return [dict(row) for row in cur.fetchall()]


def query_one(sql: str, params: Sequence[Any] | None = None) -> dict | None:
    """Run a SELECT and return the first row (or None)."""
    with connection() as conn:
        with conn.cursor() as cur:
            cur.execute(sql, params or ())
            row = cur.fetchone()
            return dict(row) if row else None


def scalar(sql: str, params: Sequence[Any] | None = None) -> Any:
    """Return the first column of the first row."""
    row = query_one(sql, params)
    if not row:
        return None
    return next(iter(row.values()))


def execute(sql: str, params: Sequence[Any] | None = None) -> int:
    """Run INSERT/UPDATE/DELETE and return the affected row count."""
    with connection() as conn:
        with conn.cursor() as cur:
            cur.execute(sql, params or ())
            return cur.rowcount


def execute_returning(sql: str, params: Sequence[Any] | None = None) -> dict | None:
    """Run an INSERT ... RETURNING and return the new row."""
    with connection() as conn:
        with conn.cursor() as cur:
            cur.execute(sql, params or ())
            row = cur.fetchone()
            return dict(row) if row else None


def health() -> dict:
    """Cheap liveness probe used by /health and the admin console."""
    started = time.perf_counter()
    try:
        value = scalar("SELECT 1 AS ok")
        latency_ms = round((time.perf_counter() - started) * 1000, 2)
        return {"ok": value == 1, "latency_ms": latency_ms, "pool": get_pool().stats()}
    except Exception as exc:
        log.error("Database health check failed: %s", exc)
        return {"ok": False, "error": str(exc), "pool": get_pool().stats()}


def apply_migrations() -> list[str]:
    """
    Apply every migrations/*.sql file once, in filename order.

    Applied versions are recorded in schema_migrations, so this is safe to run
    on every start. Each file must be idempotent (IF NOT EXISTS).
    """
    migrations_dir = BASE_DIR / "migrations"
    if not migrations_dir.exists():
        return []

    applied: list[str] = []
    with connection() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                CREATE TABLE IF NOT EXISTS schema_migrations (
                    version    TEXT PRIMARY KEY,
                    applied_at TIMESTAMPTZ NOT NULL DEFAULT now()
                )
                """
            )
            cur.execute("SELECT version FROM schema_migrations")
            done = {row["version"] for row in cur.fetchall()}

            for path in sorted(migrations_dir.glob("*.sql")):
                version = path.stem
                if version in done:
                    continue
                log.info("Applying migration %s", version)
                cur.execute(path.read_text(encoding="utf-8"))
                cur.execute(
                    "INSERT INTO schema_migrations (version) VALUES (%s) "
                    "ON CONFLICT (version) DO NOTHING",
                    (version,),
                )
                applied.append(version)
    return applied


def order_by_name(column: str = "fullname") -> str:
    """
    Case-insensitive ORDER BY that works on PostgreSQL.

    The old code used SQLite's `COLLATE NOCASE`, which does not exist in
    PostgreSQL and made /api/students and /api/teachers return HTTP 500.
    """
    if not column.replace("_", "").isalnum():
        raise ValueError("Unsafe column name")
    return f"ORDER BY lower({column}) ASC"
