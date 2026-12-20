"""
Production server launcher (Windows-friendly).
Author : Newton Paul
Project: Mengo Hub School (MHS)
Created: 2026-12-05
Updated: 2026-12-09 - clear start-up checklist and live status lines, so a
         failure names the step it happened in.

Purpose: Run the app with Waitress, a production-grade pure-Python WSGI server.

Why Waitress? Gunicorn does not run on Windows. Waitress has no dependency on
fork(), handles keep-alive, and scales with threads, which suits a Windows
server. On Linux, prefer gunicorn (see wsgi.py) - it scales with processes.

Scaling notes:
  * Waitress uses select(), and Windows allows only 512 sockets per select()
    call. One Waitress process therefore cannot hold thousands of open
    connections. Keep --connections at or below 400 here.
  * For 8,000+ simultaneous connections use scripts/serve_async.py
    (Hypercorn, asyncio). See docs/CAPACITY.md for the measurements.
  * You can still run 2-4 Waitress processes behind a reverse proxy for CPU
    cores, but the proxy then owns the open connections.
  * every process keeps its own PostgreSQL pool (DB_POOL_MAX),
  * Redis keeps sessions, rate limits and caches shared between processes.

Examples:
    python scripts/serve.py --host 127.0.0.1 --port 5000 --threads 64
    python scripts/serve.py --status          # check the running system only
    python scripts/serve.py --quiet           # hide the request log
"""

from __future__ import annotations

import argparse
import os
import sys
import time
from datetime import datetime
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

GREEN = "\033[32m"
RED = "\033[31m"
YELLOW = "\033[33m"
DIM = "\033[2m"
RESET = "\033[0m"


def _colour(text: str, colour: str) -> str:
    """Colour only when the terminal can show it (no colour in a log file)."""
    if os.getenv("NO_COLOR") or not sys.stdout.isatty():
        return text
    return f"{colour}{text}{RESET}"


def step(name: str, ok: bool, detail: str = "") -> None:
    mark = _colour("  ok ", GREEN) if ok else _colour(" fail", RED)
    tail = f"  {DIM}{detail}{RESET}" if detail else ""
    print(f"[{mark}] {name}{tail}", flush=True)


def info(message: str) -> None:
    print(f"[ info ] {message}", flush=True)


def banner(cfg) -> None:
    print("", flush=True)
    print(_colour("  Mengo Hub School (MHS)", GREEN), flush=True)
    print(f"  {cfg.SITE_NAME} · environment: {cfg.ENV}", flush=True)
    print(f"  {datetime.now():%Y-%m-%d %H:%M:%S}", flush=True)
    print("", flush=True)


def check_status() -> int:
    """Print the state of the database, the cache and the build, then exit."""
    banner_now = datetime.now()
    print(f"Status check at {banner_now:%H:%M:%S}", flush=True)
    try:
        from mhs import db
        from mhs.cache import get_cache
        from mhs.config import get_config
        from mhs.services import curriculum

        cfg = get_config()
        step("settings loaded", True, f"env={cfg.ENV}")
        health = db.health()
        step("database", bool(health.get("ok")),
             f"{health.get('latency_ms', '?')} ms · pool {health.get('pool', {})}")
        cache = get_cache()
        step("cache", True, cache.backend_name)
        stats = curriculum.stats()
        step("curriculum", stats["subjects"] > 0,
             f"{stats['subjects']} subjects · {stats['topics']} topics")
        from mhs.api import ALL_BLUEPRINTS

        step("routes", True, f"{len(ALL_BLUEPRINTS)} blueprints")
        return 0 if health.get("ok") else 1
    except Exception as exc:
        step("status", False, str(exc))
        return 1


def run(app=None, host: str | None = None, port: int | None = None,
        threads: int = 64, connections: int = 400, quiet: bool = False) -> None:
    """Start Waitress. Imported by run.py as well."""
    from waitress import serve

    from mhs.config import get_config
    from mhs.logging_setup import get_logger

    cfg = get_config()
    banner(cfg)

    started = time.perf_counter()
    if app is None:
        info("building the application (settings, database, routes)…")
        try:
            from mhs import create_app

            app = create_app()
        except Exception as exc:
            step("application start-up", False, str(exc))
            raise
    step("application built", True, f"{(time.perf_counter() - started) * 1000:.0f} ms")

    host = host or cfg.HOST
    port = port or cfg.PORT
    log = get_logger("mhs.serve")

    try:
        from mhs import db
        from mhs.cache import get_cache
        from mhs.services import curriculum

        health = db.health()
        step("database reachable", bool(health.get("ok")),
             f"{health.get('latency_ms', '?')} ms")
        step("cache ready", True, get_cache().backend_name)
        stats = curriculum.stats()
        step("curriculum loaded", stats["subjects"] > 0,
             f"{stats['subjects']} subjects · {stats['topics']} topics")
    except Exception as exc:
        step("pre-flight", False, str(exc))

    print("", flush=True)
    print(_colour(f"  Serving on http://{host}:{port}", GREEN), flush=True)
    print(f"  threads={threads}  connections={connections}  "
          f"backlog=4096  channel_timeout=120s", flush=True)
    print(f"  health: http://{host}:{port}/health", flush=True)
    print(f"  stop:   Ctrl+C", flush=True)
    print("", flush=True)

    log.info("Serving MHS on http://%s:%s with %s threads", host, port, threads)
    try:
        serve(
            app,
            host=host,
            port=port,
            threads=threads,
            ident="MHS",
            channel_timeout=120,
            # Enough spare sockets for a school behind one NAT address. Threads
            # are what actually process requests; this caps accepted sockets.
            connection_limit=connections,
            backlog=4096,
            cleanup_interval=30,
        )
    except KeyboardInterrupt:
        print("", flush=True)
        info("stopping: server closed")
    except Exception as exc:
        step("server stopped with an error", False, str(exc))
        raise


def main() -> None:
    parser = argparse.ArgumentParser(description="Run MHS with Waitress")
    parser.add_argument("--host", default=None, help="address to bind (default 127.0.0.1)")
    parser.add_argument("--port", type=int, default=None, help="port to bind (default 5000)")
    parser.add_argument("--threads", type=int, default=64, help="worker threads (default 64)")
    parser.add_argument("--connections", type=int, default=400,
                        help="maximum accepted connections (default 400; "
                             "Windows select() caps one process at 512)")
    parser.add_argument("--status", action="store_true",
                        help="check the database, cache and content, then exit")
    parser.add_argument("--quiet", action="store_true", help="hide the request log")
    args = parser.parse_args()

    if args.status:
        raise SystemExit(check_status())

    if args.quiet:
        import logging

        logging.getLogger("waitress").setLevel(logging.ERROR)

    run(host=args.host, port=args.port, threads=args.threads,
        connections=args.connections, quiet=args.quiet)


if __name__ == "__main__":
    main()
