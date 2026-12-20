"""
Concurrent load test.

Author : Newton Paul
Project: Mengo Hub School (MHS)
Created: 2026-12-05
Purpose: Answer one question honestly: can this deployment hold 8,000 people
         at once? It opens N real keep-alive connections, sends requests, and
         reports throughput, latency percentiles and errors.

Example:
    # 8,000 simultaneous connections, one request each
    python scripts/load_test.py --connections 8000 --requests 1 --path /health

    # sustained load: 400 workers, 25 requests each, on a database-backed route
    python scripts/load_test.py --connections 400 --requests 25 --path /api/status

Notes:
  * use --path /health for the cached, cheapest route;
  * use --path /api/status for a route that touches the database;
  * the client and the server share one machine here, so the client costs CPU
    too. On a dedicated load machine the server would report higher numbers.
"""

from __future__ import annotations

import argparse
import asyncio
import statistics
import sys
import time

import aiohttp


async def worker(session: aiohttp.ClientSession, url: str, count: int,
                 latencies: list[float], errors: list[str], start_barrier: asyncio.Event) -> None:
    await start_barrier.wait()
    for _ in range(count):
        started = time.perf_counter()
        try:
            async with session.get(url) as response:
                await response.read()
                if response.status >= 400:
                    errors.append(f"HTTP {response.status}")
                    continue
                latencies.append((time.perf_counter() - started) * 1000)
        except Exception as exc:  # noqa: BLE001 - every failure type is worth counting
            errors.append(type(exc).__name__)


def percentile(values: list[float], fraction: float) -> float:
    if not values:
        return 0.0
    ordered = sorted(values)
    index = min(len(ordered) - 1, int(round(fraction * (len(ordered) - 1))))
    return ordered[index]


async def run(args: argparse.Namespace) -> int:
    connector = aiohttp.TCPConnector(
        limit=args.connections,
        limit_per_host=args.connections,
        ttl_dns_cache=300,
        enable_cleanup_closed=True,
    )
    timeout = aiohttp.ClientTimeout(total=args.timeout, connect=args.timeout)
    headers = {"Accept": "application/json", "Accept-Encoding": "gzip"}

    latencies: list[float] = []
    errors: list[str] = []
    barrier = asyncio.Event()

    print(f"Opening {args.connections:,} connections to {args.url} …")
    async with aiohttp.ClientSession(connector=connector, timeout=timeout, headers=headers) as session:
        tasks = [
            asyncio.create_task(worker(session, args.url, args.requests, latencies, errors, barrier))
            for _ in range(args.connections)
        ]
        # Give the client time to establish sockets before the timer starts.
        await asyncio.sleep(args.settle)
        started = time.perf_counter()
        barrier.set()
        await asyncio.gather(*tasks)
        elapsed = time.perf_counter() - started

    total = len(latencies) + len(errors)
    rate = total / elapsed if elapsed else 0
    print()
    print("=" * 62)
    print(f"Target        : {args.url}")
    print(f"Connections   : {args.connections:,}")
    print(f"Requests      : {total:,} in {elapsed:.2f}s")
    print(f"Throughput    : {rate:,.0f} requests/second")
    print(f"Succeeded     : {len(latencies):,}")
    print(f"Failed        : {len(errors):,}")
    if latencies:
        print(f"Latency p50   : {statistics.median(latencies):,.0f} ms")
        print(f"Latency p95   : {percentile(latencies, 0.95):,.0f} ms")
        print(f"Latency p99   : {percentile(latencies, 0.99):,.0f} ms")
        print(f"Latency max   : {max(latencies):,.0f} ms")
    if errors:
        unique: dict[str, int] = {}
        for item in errors:
            unique[item] = unique.get(item, 0) + 1
        print("Error types   :", ", ".join(f"{k} x{v}" for k, v in sorted(unique.items())))
    print("=" * 62)

    # How many users this throughput can serve at a given pace. Only meaningful
    # for a clean run; a lossy run says nothing about capacity.
    if errors:
        print("Capacity estimate skipped: this run lost requests, so its rate is not a ceiling.")
    else:
        for think in (10, 20, 30, 60):
            print(f"  at 1 request / {think:>2}s per user -> about {rate * think:,.0f} users")
    return 0 if not errors else 1


def main() -> int:
    parser = argparse.ArgumentParser(description="Concurrent load test for MHS")
    parser.add_argument("--url", default="http://127.0.0.1:5000/health")
    parser.add_argument("--connections", type=int, default=200)
    parser.add_argument("--requests", type=int, default=1, help="requests per connection")
    parser.add_argument("--timeout", type=float, default=90)
    parser.add_argument("--settle", type=float, default=1.5, help="seconds to open sockets before timing")
    args = parser.parse_args()

    try:
        return asyncio.run(run(args))
    except KeyboardInterrupt:
        return 130


if __name__ == "__main__":
    sys.exit(main())
