# Engineering instructions for Mengo Hub School

## Priorities
1. Preserve existing behaviour and school workflows.
2. Finish and stabilize existing features before adding new ones.
3. Prefer small, reversible changes with clear tests.
4. Keep the application usable without Redis or any language-model provider.
5. Avoid unnecessary dependencies, infrastructure, and recurring costs.

## Architecture
- The Flask application package lives in `mhs/`.
- HTTP blueprints live in `mhs/api/`; shared business logic lives in `mhs/services/`.
- Jinja templates live in `templates/`; browser assets live in `public/`.
- Curriculum and other authored content live in `data/`.
- Database changes must be additive, reversible where practical, and delivered as ordered SQL migrations in `migrations/`.
- Keep local tools and generated output out of the application package.

## Security and privacy
- Never commit credentials, tokens, private keys, local certificates, database exports, logs, or real student records.
- Never expose database service-role credentials or privileged keys to browser code.
- Preserve server-side authorization, CSRF protection, session checks, and role isolation.
- Treat all school records as sensitive even when working with synthetic test data.
- Do not weaken security controls to make tests pass.

## Change process
- Read the affected code and its callers before editing.
- Do not change the default branch directly. Work on a feature branch and open a pull request.
- Run the narrowest relevant tests, then the full regression suite when feasible.
- Report exactly what changed and which checks actually ran. Never claim a test or deployment passed without evidence.
- Do not deploy to production, merge a pull request, delete user data, spend money, or send external messages without explicit approval.

## Quality bar
- Keep interfaces simple and responsive on school computers and phones.
- Use existing design tokens and components instead of introducing competing styles.
- Avoid duplicate implementations and unnecessary abstractions.
- Document new configuration, migrations, operational steps, and known limitations.
