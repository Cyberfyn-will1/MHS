# MHS engineering playbook

## Runtime map

MHS is a Flask application backed by PostgreSQL. Redis is an optional shared cache; the application has an in-process fallback. The browser interface is served from `public/`, with Jinja templates in `templates/`.

| Area | Location |
| --- | --- |
| Flask app factory and core modules | `mhs/` |
| HTTP API blueprints | `mhs/api/` |
| Shared business services | `mhs/services/` |
| Browser pages and assets | `public/` |
| Jinja templates | `templates/` |
| Curriculum and authored content | `data/` |
| Base PostgreSQL schema | `schema.sql` |
| Incremental SQL migrations | `migrations/` |
| Operational scripts | `scripts/` |
| Regression tests | `tests/` |

The package layout matters: entry points import `mhs`, so application modules must remain inside the `mhs/` package. The repository baseline previously stored those modules at the root; this branch restores the layout described by `STRUCTURE.md`.

## Local development

1. Create and activate a Python virtual environment.
2. Install `requirements.txt`.
3. Copy `.env.example` to `.env` and set a unique `SECRET_KEY`, an administrator password, and a PostgreSQL URL.
4. Create an empty database and apply the base schema once with `psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f schema.sql`.
5. Start the application. The app factory applies incremental migrations from `migrations/` and bootstraps the configured administrator.
6. Redis may be disabled for a single-machine development setup.
7. Run `python -m compileall -q mhs tests`.
8. Run `python -m pytest tests -q`.
9. For local HTTPS, use the repository's certificate-generation script. Keep generated certificate and key files local; do not commit them.

## CI

GitHub Actions runs on pushes, pull requests, manual dispatch, and once daily at approximately 08:00 Kampala time. It provisions a disposable PostgreSQL 16 service, installs the runtime dependencies, loads `schema.sql` as the base schema, compiles the application, and runs the production regression suite. The app factory then applies incremental migrations in order.

CI credentials are synthetic, short-lived job environment values. They are not production credentials and must never be reused.

## Change checklist

- Read the existing implementation and callers before editing.
- Preserve permission checks, CSRF, session behaviour, and role boundaries.
- Add or update tests for changed behaviour.
- Add database changes as ordered migrations.
- Keep Redis and AI features optional.
- Do not add real student data, secrets, local keys, logs, or database exports.
- Verify the actual CI result before saying a change is tested.
- Use a feature branch and pull request. Do not merge or deploy automatically.

## Deployment boundary

The current application is a Flask/PostgreSQL service. A Vercel connection alone does not establish a valid deployment target. Confirm the intended runtime, database connectivity, persistent storage needs, environment variables, and deployment health checks before wiring or deploying it. Supabase and Vercel projects were not visible to the connected accounts during this inspection, so no external project configuration has been changed.
