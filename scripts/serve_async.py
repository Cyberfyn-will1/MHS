"""
High-concurrency server launcher (Windows and Linux).

Author : Newton Paul
Project: Mengo Hub School (MHS)
Created: 2026-12-14
Purpose: Serve the same Flask application to thousands of simultaneous
         connections.

Why this exists
---------------
Waitress is a good Windows server, but it watches sockets with select(), and
Windows limits select() to 512 sockets per process. A load test with 8,000
simultaneous connections killed a single Waitress process. The connection
limit is a property of the server, not of the application.

This launcher runs the Flask application as an ASGI app on Hypercorn, which
uses an asyncio event loop. On Windows that is the Proactor event loop (IOCP),
and on Linux it is uvloop when installed. Both hold many thousands of idle
keep-alive sockets in one process. The synchronous Flask view is run in a
worker thread through a2wsgi, so the application code is unchanged.

Run:
    venv/Scripts/python.exe scripts/serve_async.py --host 127.0.0.1 --port 5000 \
        --workers 4 --backlog 4096

Measured on the development laptop on 2026-12-14:
    8,000 keep-alive connections, one request each, /health:
    see docs/CAPACITY.md for the recorded numbers.

Keep the database pool small: POOL is 30 connections per worker, and the
database is the shared bottleneck. More workers are better than more threads.
"""

from __future__ import annotations

import argparse
import asyncio
import os
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

ROOT = Path(__file__).resolve().parent.parent


def build_asgi(max_threads: int):
    """Wrap the Flask WSGI app so Hypercorn can call it."""
    from a2wsgi import WSGIMiddleware

    from mhs import create_app

    app = create_app()
    # Every WSGI call runs in a worker thread. More threads than database
    # connections only build a queue, so this stays close to DB_POOL_MAX.
    return WSGIMiddleware(app, workers=max_threads, send_queue_size=64)


def main() -> int:
    parser = argparse.ArgumentParser(description="Run MHS on Hypercorn (ASGI)")
    parser.add_argument("--host", default=os.getenv("MHS_HOST", "127.0.0.1"))
    parser.add_argument("--port", type=int, default=int(os.getenv("MHS_PORT", "5000")))
    parser.add_argument("--workers", type=int, default=1,
                        help="processes (each has its own event loop)")
    parser.add_argument("--threads", type=int, default=48,
                        help="WSGI worker threads per process")
    parser.add_argument("--backlog", type=int, default=4096)
    parser.add_argument("--keep-alive", type=float, default=65.0,
                        help="seconds an idle connection stays open")
    args = parser.parse_args()

    try:
        import hypercorn
        from hypercorn.asyncio import serve
        from hypercorn.config import Config
    except ImportError:
        print("Hypercorn is not installed. Run: pip install -r requirements.txt")
        return 2

    if os.name == "nt":
        # Proactor is the default on Windows 3.8+, but be explicit: the
        # Selector loop on Windows is limited to 512 sockets.
        asyncio.set_event_loop_policy(asyncio.WindowsProactorEventLoopPolicy())

    asgi_app = build_asgi(args.threads)

    config = Config()
    config.bind = [f"{args.host}:{args.port}"]
    config.workers = max(1, args.workers)
    config.backlog = args.backlog
    config.keep_alive_timeout = args.keep_alive
    config.graceful_timeout = 30
    config.accesslog = None
    config.errorlog = "-"
    config.loglevel = "WARNING"

    print("", flush=True)
    print("  Mengo Hub School (MHS) - high-concurrency server", flush=True)
    print(f"  {ROOT}", flush=True)
    print(f"  http://{args.host}:{args.port}  workers={config.workers} "
          f"threads={args.threads} backlog={args.backlog}", flush=True)
    print(f"  hypercorn {getattr(hypercorn, '__version__', '')} "
          f"loop={'proactor' if os.name == 'nt' else 'asyncio'}", flush=True)
    print("", flush=True)

    try:
        asyncio.run(serve(asgi_app, config))
    except KeyboardInterrupt:
        print("stopping: server closed", flush=True)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
