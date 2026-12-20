# Mengo Hub — project structure

Author: Newton Paul · Updated: 9 December 2026

Read this page first. Every folder below has one job.

```
MHS/
├── run.py                 Start the app (development entry point)
├── wsgi.py                Entry point for gunicorn / IIS / production
├── schema.sql             Original database baseline (reference)
├── requirements.txt       Python packages
├── .env                   Private settings and secrets (never commit)
├── STRUCTURE.md           This file
├── README.md              What the system is and how to run it
│
├── mhs/                   Application package — the code you edit
│   ├── __init__.py        App factory: settings, security, pages, routes
│   ├── config.py          Reads .env, validates secrets
│   ├── db.py              PostgreSQL pool, queries, migrations
│   ├── cache.py           Redis, with an in-process fallback
│   ├── auth.py            Sessions, sign-in, role checks
│   ├── roles.py           24 roles, permissions and dashboard panels
│   ├── security.py        Hashing, CSRF, input cleaning
│   ├── web.py             Landing page, study page, terms, cube rules
│   ├── api/               HTTP APIs (one file per area)
│   │   ├── auth_api.py       login, logout, recovery, onboarding
│   │   ├── dashboard_api.py  role dashboard data
│   │   ├── study_api.py      subjects, summaries, quiz, progress
│   │   ├── terms_api.py      terms status and acceptance
│   │   ├── quiz_api.py       question bank quizzes
│   │   ├── core_api.py       students, teachers, updates, messages
│   │   ├── admin_api.py      administration console
│   │   └── ai_api.py         offline model chat
│   └── services/          Shared logic
│       ├── curriculum.py    Loads the topic bank, builds quizzes
│       ├── terms.py         Terms acceptance (audit trail)
│       ├── audit.py         Security event log
│       └── ai_local.py      GGUF inference
│
├── templates/             Jinja pages
│   └── landing/           base.html, index.html, _macros.html
│
├── public/                Static site served at /
│   ├── login.html         Sign-in (student / teacher / staff)
│   ├── dashboard-shell.html  Role dashboard
│   ├── study.html         Study studio (subjects, summaries, quiz)
│   ├── terms.html         Terms of use and behaviour
│   ├── admin.html         Administration console
│   ├── onboarding.html    First-login setup
│   ├── css/app.css        App styles, light + dark themes
│   ├── js/                app-shell.js, dashboard-app.js, study.js, terms.js
│   ├── images/brand/      Mengo badge icons (favicon, app icons)
│   └── landing/           Construction FX kit
│       ├── css/           app.css (compiled Tailwind) + mhs.css (kit)
│       ├── js/            main.js, boot.js, cube.js, construction/
│       └── images/        campus.jpg, classroom.jpg
│
├── data/
│   └── curriculum/
│       ├── curriculum.json  49 subjects, 222 topics (generated)
│       └── challenges.json  Combined hard scenarios (authored)
│
├── migrations/            SQL applied once, in order, at start-up
├── scripts/               Tools (see below)
├── tests/                 pytest regression suite
├── docs/                  Guides; docs/archive holds old reports
├── reference/             Source projects used as design references
│   ├── mhs-flask-landing/            cursor swarm + cube original
│   └── interactive-uneb-revision-platform/  curriculum source
├── backups/               Database exports
├── certs/                 Local TLS certificate
├── logs/                  Application log
└── tools/                 nginx and portable Redis
```

## Scripts you will use

| Script | What it does |
| --- | --- |
| `scripts/serve.py` | Start the server with a start-up checklist. `--status` checks the system and exits. |
| `scripts/database_admin.py` | Menu: create database, create/rotate user, grant rights, export, restore. |
| `scripts/build_curriculum.mjs` | Rebuild the topic bank from `reference/`. |
| `scripts/smoke_test.py` | Sign in and exercise the real API end to end. |
| `scripts/security_check.py` | Header, role and secret checks over HTTP. |
| `scripts/load_test.py` | Concurrent load test with percentiles. |
| `scripts/cluster.py` | Start or stop several Waitress workers. |
| `scripts/make_cert.py` / `serve_tls.py` / `tls_check.py` | Local HTTPS. |
| `scripts/backup.py` | Database backup. |

## Rules of the house

1. Secrets live in `.env` only. Never in code, HTML or the console.
2. Every page that needs an account is also blocked on the server, not only in JavaScript.
3. New content goes in `data/`, not inside a Python file.
4. New pages: file in `public/`, styles in `public/css/app.css`, theme tokens reused.
5. Run `pytest tests -q` before you call a change finished.
