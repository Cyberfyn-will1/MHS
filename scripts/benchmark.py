"""
Load check for MHS.

Author : Newton Paul
Project: Mengo Hub School (MHS)
Created: 2026-12-05
Purpose: Measure how many requests per second one running server instance can
         answer, so capacity claims are based on numbers rather than hope.

Run the server first, then:
    venv/Scripts/python.exe scripts/benchmark.py --base http://127.0.0.1:5000 \
        --clients 50 --requests 2000

What the result means:
  * "requests/sec" is throughput for this machine and this endpoint;
  * a cached status/health endpoint measures the web tier;
  * a database-backed endpoint measures the whole stack;
  * real classroom traffic is a mix, mostly light reads, so use the lower
    number as the planning figure.

Do not run this against production during school hours.
"""

from __future__ import annotations

import argparse
import statistics
import time
from concurrent.futures import ThreadPoolExecutor

import requests


def timed_get(url: str) -> tuple[float, int]:
    started = time.perf_counter()
    try:
        response = requests.get(url, timeout=15)
        code = response.status_code
    except Exception:
        code = 0
    return (time.perf_counter() - started) * 1000, code


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--base", default="http://127.0.0.1:5000")
    parser.add_argument("--path", default="/health")
    parser.add_argument("--clients", type=int, default=50)
    parser.add_argument("--requests", type=int, default=2000)
    args = parser.parse_args()

    # Git Bash on Windows rewrites an argument that starts with "/" into a
    # path such as C:/Program Files/Git/health. Catch that here instead of
    # benchmarking a wrong URL.
    if not args.path.startswith("/"):
        print("The --path value must start with '/', for example --path /health")
        print("In Git Bash, set MSYS2_ARG_CONV_EXCL='*' first.")
        return 2
    url = args.base.rstrip("/") + args.path
    print(f"Target {url} with {args.clients} concurrent clients, {args.requests} requests")

    durations: list[float] = []
    codes: dict[int, int] = {}
    started = time.perf_counter()

    with ThreadPoolExecutor(max_workers=args.clients) as pool:
        for duration, code in pool.map(lambda _: timed_get(url), range(args.requests)):
            durations.append(duration)
            codes[code] = codes.get(code, 0) + 1

    elapsed = time.perf_counter() - started
    durations.sort()
    p95 = durations[int(len(durations) * 0.95) - 1] if durations else 0

    print("-" * 52)
    print(f"Elapsed            : {elapsed:.2f} s")
    print(f"Requests/sec       : {len(durations) / elapsed:.1f}")
    print(f"Median latency     : {statistics.median(durations):.1f} ms")
    print(f"95th percentile    : {p95:.1f} ms")
    print(f"Slowest request    : {max(durations):.1f} ms")
    print(f"Status codes       : {codes}")
    print("-" * 52)
    print("Note: one process on one laptop. Production runs 2-4 processes")
    print("behind a reverse proxy with Redis shared between them.")
    return 0 if codes.get(200, 0) == len(durations) else 1


if __name__ == "__main__":
    raise SystemExit(main())
