# MHS project inventory

## Application

- **Product:** Mengo Hub School (MHS), a school portal for students, teachers, parents, and staff.
- **Backend:** Python and Flask.
- **Database:** PostgreSQL, with ordered SQL migrations in `migrations/`.
- **Cache:** Redis is optional; an in-process fallback is available.
- **Frontend:** Static browser pages and assets in `public/`, plus Jinja templates in `templates/`.
- **Study content:** Curriculum files in `data/curriculum/`; the README documents 49 subjects and 222 topics.
- **Tests:** `tests/test_production.py`, run through pytest.

## Main code areas

- `mhs/`: app factory, configuration, authentication, database access, roles, security, and web routes.
- `mhs/api/`: authentication, dashboard, study, terms, admin, quiz, wellbeing, and core APIs.
- `mhs/services/`: curriculum, terms, audit, wellbeing, and optional local AI services.
- `scripts/`: startup, database, smoke, security, load, backup, and operational tools.
- `reference/`: source projects retained as design or curriculum references, not the live Flask app.

## Current engineering priorities

1. Establish a reliable Linux-compatible package layout and repeatable CI.
2. Run the regression suite against disposable PostgreSQL in CI.
3. Audit migrations and production configuration before choosing a hosting target.
4. Keep school workflows independent of optional Redis and AI services.
5. Add new features only after existing workflows and role boundaries are verified.

## External integrations

At inspection time, the connected Supabase and Vercel accounts returned no projects. No Supabase schema, Vercel project, environment variable, or deployment was changed. Recheck account/team selection before configuring either service.
