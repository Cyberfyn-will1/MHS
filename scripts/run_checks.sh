#!/usr/bin/env bash
#
# MHS check pipeline.
#
# Author : Newton Paul
# Project: Mengo Hub School (MHS)
# Created: 2026-12-14
# Purpose: Run every gate a change must pass, in the right order, on a private
#          port so the developer's own server on :5000 keeps running.
#
# Usage:
#   bash scripts/run_checks.sh            # unit + live checks
#   bash scripts/run_checks.sh unit       # tests only, no server
#   bash scripts/run_checks.sh live       # smoke, pen test, security scan
#   bash scripts/run_checks.sh all        # default
#
# Exit code 0 means every gate passed.

set -u

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT" || exit 2

PY="venv/Scripts/python.exe"
[ -x "$PY" ] || PY="venv/bin/python"
[ -x "$PY" ] || PY="python"
[ -x "$PY" ] || PY="python3"

PORT="${MHS_CHECK_PORT:-5099}"
BASE="http://127.0.0.1:${PORT}"
MODE="${1:-all}"
LOG="logs/checks-server.log"
FAILED=0

step() { printf '\n=== %s ===\n' "$1"; }
fail() { printf 'FAILED: %s\n' "$1"; FAILED=1; }

# The administrator password is read from .env; it is never printed.
ADMIN_PASSWORD="$(grep '^ADMIN_PASSWORD=' .env 2>/dev/null | cut -d= -f2- | tr -d '\r')"
[ -n "$ADMIN_PASSWORD" ] || fail "ADMIN_PASSWORD is missing from .env"
export ADMIN_PASSWORD
export PYTHONIOENCODING=utf-8
export PYTHONUTF8=1

if [ "$MODE" = "unit" ] || [ "$MODE" = "all" ]; then
  step "unit and regression tests"
  "$PY" -m pytest tests -q || fail "pytest"
fi

SERVER_PID=""
stop_server() {
  if [ -n "$SERVER_PID" ]; then
    kill "$SERVER_PID" 2>/dev/null || true
    wait "$SERVER_PID" 2>/dev/null || true
    SERVER_PID=""
  fi
}
trap 'stop_server' EXIT INT TERM

if [ "$MODE" = "live" ] || [ "$MODE" = "all" ]; then
  step "start a private server on :${PORT}"
  mkdir -p logs
  "$PY" scripts/serve_async.py --host 127.0.0.1 --port "$PORT" \
      --workers 1 --threads 24 >"$LOG" 2>&1 &
  SERVER_PID=$!

  READY=0
  for _ in $(seq 1 60); do
    if curl -fsS --max-time 2 "$BASE/health" >/dev/null 2>&1; then
      READY=1
      break
    fi
    sleep 1
  done
  if [ "$READY" -ne 1 ]; then
    fail "server did not become healthy (see $LOG)"
    tail -20 "$LOG" 2>/dev/null
  else
    step "signed-in smoke test"
    MSYS2_ARG_CONV_EXCL='*' "$PY" scripts/smoke_test.py --base "$BASE" \
        --username "${ADMIN_USERNAME:-admin}" --password "$ADMIN_PASSWORD" \
      || fail "smoke test"

    step "penetration test"
    MSYS2_ARG_CONV_EXCL='*' "$PY" scripts/pen_test.py --base "$BASE" \
      || fail "penetration test"

    # Last: this check deliberately exhausts the sign-in rate limit for one
    # address, so nothing may run after it on the same server.
    step "live security scan"
    MSYS2_ARG_CONV_EXCL='*' "$PY" scripts/security_check.py --base "$BASE" \
        --password "$ADMIN_PASSWORD" \
      || fail "security check"
  fi
fi

printf '\n'
if [ "$FAILED" -eq 0 ]; then
  echo "All checks passed."
else
  echo "One or more checks failed. See the output above."
fi
exit "$FAILED"
