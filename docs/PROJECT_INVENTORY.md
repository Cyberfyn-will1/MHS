# MHS project inventory

## Application

- **Product:** Mengo Hub School (MHS), a school portal for students, teachers, parents, and staff.
- **Backend:** Python and Flask.
- **Database:** PostgreSQL hosted by the connected Supabase project `mhs-staging` (EU West), with ordered SQL migrations in `migrations/`; the Vercel app currently uses this database.
- **Cache:** Redis is optional; an in-process fallback is available.
- **Frontend:** Static browser pages and assets in `public/`, plus Jinja templates in `templates/`.
- **Study content:** Curriculum files in `data/curriculum/`; current snapshot contains 49 subjects and 222 topics. Structural coverage audit and verified-resource catalogue service are available; NCDC source mapping and resource curation remain incomplete.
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

The Vercel project `mengo-hub-school` is connected to `Cyberfyn-will1/MHS`; production URL is `https://mengo-hub-school.vercel.app`. The Supabase project `mhs-staging` (region `eu-west-1`) is active and its PostgreSQL database is the application's current database. Do not use it for synthetic demo records because the live Vercel app also connects to it. Public registration requires SMTP configuration; the Learning Tutor's inference requires a configured GGUF model or online provider. See `docs/ROADMAP_8_PHASES.md` and `docs/REGISTRATION_AND_TUTOR_SETUP.md` for current blockers and phase gates.
