# MHS operations runbook

Author: Newton Paul
Project: Mengo Hub School (MHS)

---

## 1. Start and stop

### Local development

```bash
scripts\start_redis.bat                       # optional, recommended
venv\Scripts\python.exe scripts\serve.py      # http://127.0.0.1:5000
```

Stop with `Ctrl+C`. If Redis was started in its own window, close that window.

### Production (Windows Server)

```powershell
# Run as a Windows service using NSSM, or start at boot with a scheduled task:
venv\Scripts\python.exe scripts\serve.py --host 127.0.0.1 --port 5000 --threads 64
```

Put IIS, nginx or Caddy in front for TLS. Only the proxy should listen on a
public address. Set these in `.env`:

```
MHS_ENV=production
COOKIE_SECURE=1
TRUST_PROXY=1
```

### Production (Linux)

```bash
gunicorn --workers 4 --threads 8 --timeout 60 --bind 127.0.0.1:5000 wsgi:app
```

---

## 2. Environment settings

`.env` is the only place secrets live. It is git-ignored.

| Setting | Purpose |
|---|---|
| `SECRET_KEY` | Signs cookies and CSRF tokens. Required, 32+ characters. |
| `DATABASE_URL` | PostgreSQL DSN. Encode special characters (`#` → `%23`). |
| `ADMIN_ID`, `ADMIN_USERNAME`, `ADMIN_PASSWORD` | The single super administrator. Reconciled on every start. |
| `REDIS_URL`, `REDIS_ENABLED` | Shared cache and rate limiting. Optional. |
| `DB_POOL_MIN`, `DB_POOL_MAX`, `DB_POOL_WAIT_SECONDS` | Connection pool sizing. |
| `API_RATE_LIMIT`, `API_ANON_RATE_LIMIT` | Requests per minute, per account and per address. |
| `LOGIN_MAX_ATTEMPTS`, `LOCKOUT_MINUTES` | Brute-force protection. |
| `GGUF_MODEL_PATH` | Offline model file. Empty means auto-detect in `models/`. |
| `COOKIE_SECURE`, `TRUST_PROXY` | Set both when running behind TLS. |

---

## 3. Backups and restore

```bash
venv\Scripts\python.exe scripts\backup.py --keep 14
```

Dumps land in `backups/mengo_hub-YYYYMMDD-HHMMSS.dump`.

**Restore drill (never restore over production):**

```bash
createdb -h 127.0.0.1 -U postgres mengo_hub_restore
pg_restore -h 127.0.0.1 -U postgres -d mengo_hub_restore backups\<file>.dump
# start the app against the restored database with DATABASE_URL pointing at it
```

Schedule the backup daily and actually restore one copy each term.

---

## 4. Redis

Local install lives in `tools/redis/` (portable build, no admin rights needed).

```bash
tools\redis\redis-server.exe --port 6379 --bind 127.0.0.1 --dir data/redis --appendonly yes
tools\redis\redis-cli.exe ping      # PONG
```

If `winget install Memurai.MemuraiDeveloper` fails with **1603**, it needed
administrator rights. Open PowerShell as administrator and run it again, or use
the portable build above.

The app works without Redis, falling back to an in-process cache. That fallback
is per worker, so rate limits are then per process rather than shared.

Never expose port 6379 publicly.

---

## 5. Roles and accounts

```bash
venv\Scripts\python.exe scripts\seed_roles.py
```

Creates one account per leadership role with a one-time password and writes
`docs/ROLE_LOGINS.md`. Existing accounts are never reset by this script.

To issue a new temporary password for someone, use the admin console
(**Recovery**) or `POST /api/admin/users/<id>/reset-password`.

---

## 6. Health and troubleshooting

| Symptom | Check |
|---|---|
| Site will not start | First lines of `logs/mhs.log`: usually a missing `SECRET_KEY` or bad `DATABASE_URL` |
| `503` from `/health` | PostgreSQL unreachable; check the service and the DSN |
| `Cache backend: memory` | Redis not running; start it (site still works) |
| Login returns 423 | Account locked after repeated failures; wait or reset from the console |
| Login returns 401 as admin | `.env` password changed but the app not restarted |
| `Database pool exhausted` in logs | Pool too small for the traffic; raise `DB_POOL_MAX` or reduce workers |
| Slow pages | Look for `Slow request` warnings in `logs/mhs.log` |

Useful endpoints:

- `GET /health` — readiness, database and cache, cached two seconds
- `GET /health?deep=1` — forces a database check
- `GET /api/status` — public, non-sensitive summary
- `GET /api/admin/sessions` — active sessions (admin only)

---

## 7. Verification commands

```bash
venv\Scripts\python.exe -m pytest tests -q                 # 26 tests
venv\Scripts\python.exe scripts\security_check.py          # 30 attack checks
venv\Scripts\python.exe scripts\benchmark.py --path "/health?deep=1"
```

---

## 8. Deploying later

1. Provision PostgreSQL and Redis on the host.
2. Copy the project without `venv/`, `archive/`, `backups/`, `data/redis/`.
3. Create `venv`, install `requirements.txt`.
4. Write `.env` with production values and a fresh `SECRET_KEY`.
5. Run `scripts/serve.py` (or gunicorn) behind the TLS proxy.
6. Confirm `/health` returns 200 over HTTPS, then run the security checks
   against the real URL.
7. Schedule backups and an uptime check.
