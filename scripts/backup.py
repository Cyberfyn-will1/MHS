"""
Database backup helper.

Author : Newton Paul
Project: Mengo Hub School (MHS)
Created: 2026-12-05
Purpose: Take a dated, compressed PostgreSQL dump into backups/.

Usage:
    venv/Scripts/python.exe scripts/backup.py
    venv/Scripts/python.exe scripts/backup.py --keep 14

Restore (into a scratch database first, never production):
    pg_restore -h 127.0.0.1 -U postgres -d mengo_hub_restore backups/<file>.dump
"""

from __future__ import annotations

import argparse
import os
import shutil
import subprocess
import sys
from datetime import datetime
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from mhs.config import get_config  # noqa: E402


def main() -> int:
    parser = argparse.ArgumentParser(description="Back up the MHS database")
    parser.add_argument("--keep", type=int, default=10, help="dumps to keep")
    args = parser.parse_args()

    cfg = get_config()
    backup_dir = ROOT / "backups"
    backup_dir.mkdir(exist_ok=True)

    pg_dump = shutil.which("pg_dump") or r"D:\Programs\bin\pg_dump"
    stamp = datetime.now().strftime("%Y%m%d-%H%M%S")
    target = backup_dir / f"mengo_hub-{stamp}.dump"

    # Parse the DSN so the password is passed through the environment, never
    # on the command line where other users could see it.
    from urllib.parse import unquote, urlparse

    parsed = urlparse(cfg.DATABASE_URL)
    env = dict(os.environ)
    env["PGPASSWORD"] = unquote(parsed.password or "")

    command = [
        pg_dump,
        "-h", parsed.hostname or "127.0.0.1",
        "-p", str(parsed.port or 5432),
        "-U", parsed.username or "postgres",
        "-d", (parsed.path or "/mengo_hub").lstrip("/"),
        "-Fc",
        "-f", str(target),
    ]
    print("Running:", " ".join(command[:4]), "...")
    result = subprocess.run(command, env=env, capture_output=True, text=True)
    if result.returncode != 0:
        print("Backup failed:", result.stderr.strip())
        return 1

    size_kb = target.stat().st_size // 1024
    print(f"Backup written: {target} ({size_kb} KB)")

    dumps = sorted(backup_dir.glob("mengo_hub-*.dump"))
    for old in dumps[: max(0, len(dumps) - args.keep)]:
        old.unlink()
        print("Removed old backup:", old.name)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
