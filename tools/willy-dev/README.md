# Willy Dev

Bounded MHS coding agent, first release. It uses FreeLLMAPI's OpenAI-compatible chat endpoint, a JSON task queue, deterministic policy checks, fixed test commands, Git branches, and draft pull requests.

Safety:
- One queued task per run; empty queue is a no-op.
- Writes only to allowlisted application/test/docs/static folders.
- Never reads secrets, env files, certificates, logs, database exports, or student data.
- Never runs model-supplied shell commands.
- Requires a clean checkout; uses a dedicated task branch.
- Runs compile checks and pytest before pushing.
- Opens draft PRs only; no merge, deployment, or default-branch writes.

Setup:
1. Merge the MHS package/CI baseline PR first.
2. Add GitHub secret FREELLMAPI_API_KEY.
3. Add repository variable FREELLMAPI_BASE_URL (HTTPS URL ending in /v1).
4. Add repository variable WILLY_DEV_ENABLED=true only after the first supervised run is ready.
5. Optionally set FREELLMAPI_MODEL (default auto).
6. Use Actions -> Willy Dev -> Run workflow for the first run.

The FreeLLMAPI gateway must be reachable from GitHub-hosted runners. A localhost URL will not work unless the gateway runs inside that runner. The API key must never be committed or pasted into chat.

Queue tasks in tasks.json. Each task needs a unique id, title, description, context_files (one or more allowlisted paths), and status=queued. Only the first queued task runs. After a successful test run, its status becomes pr_open in the PR branch. If the PR is closed without merging, manually reset that task to queued.

Local dry run:
Set FREELLMAPI_BASE_URL, FREELLMAPI_API_KEY, and optionally FREELLMAPI_MODEL in your shell, then run:
python tools/willy-dev/willy_dev.py --dry-run

This is a scheduled GitHub Actions runner, not an always-on computer. One inference request and one task are allowed per run. Maximum output is capped at 10,000 tokens per provider response; the model may stop earlier. The cap can be lowered with `WILLY_DEV_MAX_TOKENS`. No paid fallback is configured by Willy Dev.
