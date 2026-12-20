"""
Run several Waitress workers behind the nginx proxy.

Author : Newton Paul
Project: Mengo Hub School (MHS)
Created: 2026-12-05
Purpose: A single Waitress process on Windows can only watch about 500 sockets
         at once, because Python's select() on Windows is limited by FD_SETSIZE
         (512). Past that, the process dies with "too many file descriptors".

         The fix is not a bigger thread count: it is to let an event-driven
         proxy hold the thousands of student connections, and keep several
         small Waitress workers behind it. This script starts those workers.

Example:
    python scripts/cluster.py --workers 4 --start-port 5001
    # then start nginx with tools/nginx/conf/mhs-local.conf

Stop them with:
    python scripts/cluster.py --stop
"""

from __future__ import annotations

import argparse
import json
import os
import subprocess
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
LOG_DIR = ROOT / "logs"
STATE_FILE = LOG_DIR / "cluster.json"
PYTHON = str(ROOT / "venv" / "Scripts" / "python.exe")
if not Path(PYTHON).exists():
    PYTHON = sys.executable


def start(workers: int, start_port: int, threads: int, connections: int) -> int:
    LOG_DIR.mkdir(exist_ok=True)
    state = {"workers": [], "started": time.strftime("%Y-%m-%d %H:%M:%S")}

    for index in range(workers):
        port = start_port + index
        log = open(LOG_DIR / f"worker-{port}.log", "a", encoding="utf-8")
        env = dict(os.environ, PYTHONIOENCODING="utf-8", PYTHONUTF8="1")
        process = subprocess.Popen(
            [PYTHON, str(ROOT / "scripts" / "serve.py"),
             "--host", "127.0.0.1", "--port", str(port),
             "--threads", str(threads), "--connections", str(connections)],
            cwd=str(ROOT), stdout=log, stderr=subprocess.STDOUT,
            env=env, creationflags=getattr(subprocess, "CREATE_NEW_PROCESS_GROUP", 0),
        )
        state["workers"].append({"pid": process.pid, "port": port, "log": str(log.name)})
        print(f"  worker {index + 1}: pid {process.pid} on http://127.0.0.1:{port}")

    STATE_FILE.write_text(json.dumps(state, indent=2), encoding="utf-8")
    print(f"\n{workers} workers started. State: {STATE_FILE}")
    print("Start the proxy:  tools\\nginx\\nginx.exe -p tools/nginx -c conf/mhs-local.conf")
    return 0


def stop() -> int:
    if not STATE_FILE.exists():
        print("No cluster state file found.")
        return 1
    state = json.loads(STATE_FILE.read_text(encoding="utf-8"))
    for worker in state.get("workers", []):
        pid = worker.get("pid")
        if not pid:
            continue
        subprocess.run(["taskkill", "/PID", str(pid), "/T", "/F"],
                       capture_output=True, text=True)
        print(f"  stopped pid {pid} (port {worker.get('port')})")
    STATE_FILE.unlink(missing_ok=True)
    print("Cluster stopped.")
    return 0


def main() -> int:
    parser = argparse.ArgumentParser(description="Start or stop MHS Waitress workers")
    parser.add_argument("--workers", type=int, default=4)
    parser.add_argument("--start-port", type=int, default=5001)
    parser.add_argument("--threads", type=int, default=64)
    parser.add_argument("--connections", type=int, default=400)
    parser.add_argument("--stop", action="store_true")
    args = parser.parse_args()

    if args.stop:
        return stop()
    return start(args.workers, args.start_port, args.threads, args.connections)


if __name__ == "__main__":
    sys.exit(main())
