# Capacity and load report

Author : Newton Paul
Project: Mengo Hub School (MHS)
Measured: 2026-12-14 on the development Windows laptop (client and server on
the same machine).

This page records what was measured. It is not a promise. Re-run the commands
on the real school server before you publish a number to anyone.

## The problem that was found

`waitress`, the original server, watches sockets with `select()`. On Windows
`select()` is limited to 512 sockets per process. A load test with 8,000
simultaneous connections **killed the single Waitress process**. No request
was answered.

The application was not at fault. The server was.

## The fix

`scripts/serve_async.py` runs the same Flask application on Hypercorn, which
uses an asyncio event loop (Windows Proactor/IOCP, uvloop on Linux when
installed). One process then holds thousands of idle keep-alive connections.
The synchronous Flask views run in worker threads through `a2wsgi`, so no
application code changed.

    venv/Scripts/python.exe scripts/serve_async.py --host 127.0.0.1 --port 5000 \
        --workers 4 --threads 48

## Results

| Test | Server | Connections | Succeeded | Failed | Throughput |
|------|--------|-------------|-----------|--------|------------|
| 8,000 connections, 1 request each | Waitress 3.0, 64 threads | 8,000 | 0 | 8,000 | process died |
| 8,000 connections, 1 request each | Hypercorn + a2wsgi, 1 process | 8,000 | 8,000 | 0 | 336 req/s |
| 2,000 requests, 50 clients | Waitress 3.0, 64 threads | 50 | 2,000 | 0 | 307 req/s |

Hypercorn run: p50 latency 15.9 s, p95 19.4 s. That latency is expected: the
client and the server share one CPU, and 8,000 answers were produced by one
Python process. The important result is that **every connection was accepted
and answered**, where Waitress accepted none.

## What "8,000 at once" means

- 8,000 open connections is a connection problem. Hypercorn solved it.
- 8,000 people pressing a button at the same instant is a CPU problem. One
  Python process answers about 300 requests per second on this laptop.
- Real classroom use is a mix: a learner loads a page every 10-60 seconds.
  At 300 requests per second that is 3,000 users at 1 request / 10 s, or
  9,000 users at 1 request / 30 s.
- Add worker processes to raise the request rate. Four workers on a 4-core
  server roughly quadruple the ceiling.

## Rules for a real deployment

1. Run `scripts/serve_async.py --workers <cores>` behind nginx (`nginx.conf`).
2. Keep `DB_POOL_MAX * workers` below PostgreSQL `max_connections`.
   For 4 workers, set `DB_POOL_MAX=20` (80 connections) or raise
   `max_connections` to 200.
3. Run Redis. Without it every worker keeps its own rate-limit counters and
   cache. The log line "Redis unavailable" is a real warning.
4. Put media behind the proxy cache. `public/images` changes rarely.
5. Watch the slow-request log. Anything over 1,000 ms is written to
   `logs/mhs.log` and is the first place to look.

## Re-run the measurement

    # server
    venv/Scripts/python.exe scripts/serve_async.py --port 5001

    # in Git Bash, stop the shell rewriting /health
    MSYS2_ARG_CONV_EXCL='*' venv/Scripts/python.exe scripts/load_test.py \
        --url http://127.0.0.1:5001/health --connections 8000 --requests 1

    MSYS2_ARG_CONV_EXCL='*' venv/Scripts/python.exe scripts/benchmark.py \
        --base http://127.0.0.1:5001 --path /health --clients 50 --requests 2000

Do not run these against a live school server during lessons.
