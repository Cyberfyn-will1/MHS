# Mengo Hub School (MHS)

One sign-in for the whole school: Mengo Senior School students, teachers and
staff. The portal gives every role the panels it needs, holds a UNEB-aligned
summary and practice bank, and works on a phone or a school computer.

**Made by Newton Paul.**

---

## Quick start (Windows)

```bash
# 1. Cache (optional, recommended)
tools\redis\start-redis-portable.cmd

# 2. Check the system: database, cache, curriculum, routes
venv\Scripts\python.exe scripts\serve.py --status

# 3. Start the server (prints a checklist as it starts)
venv\Scripts\python.exe scripts\serve.py --host 127.0.0.1 --port 5000 --threads 64

# 4. Open http://127.0.0.1:5000
```

Sign in with the administrator account in `.env`
(`ADMIN_USERNAME` / `ADMIN_PASSWORD`). Other accounts are issued by the school
office; see `docs/ACCOUNT_GROUPS.md` for the three groups.

New machine:

```bash
python -m venv venv
venv\Scripts\pip install -r requirements.txt
copy .env.example .env        # then set SECRET_KEY and ADMIN_PASSWORD
venv\Scripts\python.exe scripts\seed_roles.py
```

---

## What is in the site

| Page | Path | Who |
| --- | --- | --- |
| Landing page | `/` | Everyone. Construction cursor team + 3D navigation cube. |
| Sign in | `/login` | Everyone. Student, teacher and staff tabs. |
| Study studio | `/subjects`, `/study` | Signed in. 49 subjects, 222 topics, quizzes. |
| Role dashboard | `/dashboard` | Signed in. Panels depend on the role. |
| Terms of use | `/terms` | Everyone. Accepted once per account. |
| Administration | `/admin` | Staff with `admin.access`. |
| Messages | `/teacher-chat` | Signed in. |
| Feedback | `/feedback` | Everyone. |

### Landing page and navigation cube

The landing page uses the construction kit from `reference/mhs-flask-landing`:
six cursor agents draw the interface, and a 3D cube opens six destinations.
Faces that belong to signed-in areas (dashboard, messages, console) show a lock
and send the visitor to sign in with a return path. Styles are compiled
locally; the site does not need a CDN.

### Study studio

Every topic gives a summary, four key terms, the rule, a worked example in
steps, two harder scenarios with model answers, and the common exam mistake.
Practice sets are marked on the server. See `docs/CURRICULUM.md`.

### Dashboards

24 roles across student, teacher and staff, each with a short panel set from
`mhs/roles.py`. Light and dark themes, chosen by the visitor and remembered.
Panels show real counts only; an empty panel says what is missing.

### Terms of use

`/terms` covers behaviour at school and online, the records the school keeps
and why, what each side agrees to, and consequences. The box must be ticked
before feature APIs open. Acceptance, version, time and a hashed address are
stored in `terms_acceptances`; `user_onboarding.terms_accepted_at` holds the
current state.

---

## Security

- Passwords are hashed, never stored or logged.
- Sessions live in the database; the browser holds a random token per tab.
- CSRF token on every state-changing request; same-origin check on writes.
- Rate limits per account and per address (a school can share one address).
- Lockout after repeated bad passwords.
- Every page and API that needs an account is blocked on the server.
- Security headers and a strict content policy on every response.
- Page guards redirect to sign-in; API guards answer `401` or `403` with a code.
- No credential appears in HTML, JavaScript or the browser console.

---

## Scripts

| Script | Use |
| --- | --- |
| `scripts/serve_async.py` | **High-concurrency server** (Hypercorn). Use this for 8,000+ connections. |
| `scripts/serve.py` | Simple Waitress server with a start-up checklist; `--status` checks and exits. |
| `scripts/run_checks.sh` | Full pipeline: tests, smoke, penetration test, security scan. |
| `scripts/database_admin.py` | Menu for database, user, grants, export, restore. |
| `scripts/build_curriculum.mjs` | Rebuild the topic bank. |
| `scripts/smoke_test.py` | Real sign-in + API walk-through. |
| `scripts/security_check.py` | HTTP security checks. |
| `scripts/pen_test.py` | Authorised attack test across four real roles. |
| `scripts/load_test.py` | Concurrent load test with percentiles. |
| `scripts/cluster.py` | Run several Waitress workers. |
| `scripts/make_cert.py`, `serve_tls.py`, `tls_check.py` | Local HTTPS. |
| `scripts/backup.py` | Database backup. |

### Database administration

```bash
venv\Scripts\python.exe scripts\database_admin.py
```

Menu: status, create database, create or rotate an application user, grant
permissions, table and index report, export for local use, restore, write
`.env.database`, test a connection.

### Database performance

Migration `2026_12_14_dashboard_indexes.sql` adds the indexes for today's
register, unread messages, fee status and staff role counts.

Migration `002_study_terms_indexes.sql` adds the indexes used by the
dashboards and the study screens:

- `students (class)`, `(role)`, `(payment_status)`,
- `student_performance (subject, score)`, `(created_at DESC)`, low scores,
- `terms_acceptances (user_id, version)`,
- `user_sessions (expires_at)`,
- assignments, updates.

Run `scripts/database_admin.py` → option 5 to see table sizes and indexes that
are never used.

---

## Tests

One command runs every gate on a private port, so your own server on `:5000`
is left alone:

```bash
bash scripts/run_checks.sh          # tests + smoke + pen test + security scan
bash scripts/run_checks.sh unit     # tests only
```

Individually:

```bash
venv\Scripts\python.exe -m pytest tests -q
venv\Scripts\python.exe scripts/smoke_test.py --base http://127.0.0.1:5000
venv\Scripts\python.exe scripts/pen_test.py --base http://127.0.0.1:5000
```

The suite covers sign-in, role isolation, CSRF, the terms gate, the nightly
close, every role dashboard and the parent link. The penetration test signs in
as a student, teacher, parent and head teacher and tries to break each
boundary. Capacity measurements and the 8,000-connection test are in
`docs/CAPACITY.md`.

## Scaling

```bash
venv\Scripts\python.exe scripts/serve_async.py --port 5000 --workers 4
```

Waitress cannot hold 8,000 connections on Windows (its `select()` loop is
limited to 512 sockets and the process dies under that load). Hypercorn holds
them. Keep `DB_POOL_MAX` low enough that `DB_POOL_MAX * workers` stays below
the PostgreSQL `max_connections` setting.

---

## Layout

`STRUCTURE.md` maps every folder. Short version:

```
mhs/          application package
templates/    Jinja pages (landing)
public/       static site, app pages, landing kit
data/         curriculum content
migrations/   SQL applied at start-up
scripts/      tools
docs/         guides (docs/archive holds old reports)
reference/    source projects used as design reference
```
