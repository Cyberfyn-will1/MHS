# GitHub Copilot instructions

Follow the repository-wide rules in `/AGENTS.md`.

For MHS changes:
- Preserve current student, teacher, parent, and staff workflows.
- Keep authorization on the server; never rely on hidden UI controls as access control.
- Keep Redis and AI providers optional. Core school workflows must work without them.
- Put Flask application modules under `mhs/`, API blueprints under `mhs/api/`, and shared services under `mhs/services/`.
- Put schema changes in ordered SQL migrations and make migrations safe to apply at startup.
- Never add secrets, private keys, real school records, database dumps, logs, or generated local certificates.
- Prefer small changes and add regression tests for changed behaviour.
- Run `python -m compileall -q mhs tests` and `python -m pytest tests -q` when the environment is available.
- Do not modify `main`, merge, or deploy to production as part of an automated task.
