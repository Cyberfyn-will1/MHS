# MHS eight-phase delivery roadmap

This roadmap tracks deliverables from repository and deployment evidence. A phase is not complete merely because a page or route exists.

| Phase | Scope | Current evidence | Exit criteria |
|---|---|---|---|
| 1. Platform foundation | Flask/Vercel routing, PostgreSQL/Supabase, authentication, sessions, security, CI | Production login route and Supabase PostgreSQL project exist; CI and routing fixes are in main | Production auth journey, migrations, security checks and health routes verified |
| 2. Role dashboards | Student, teacher, admin and staff dashboards; responsive shared shell; compact navigation | Dashboard/admin refinements carried in PR #9 and PR #10 | All role journeys tested with synthetic accounts; every navigation action opens the intended page |
| 3. Registration and trials | Learner signup, email verification, guardian approval, 14-day trial and expiry | Registration page/API and migration 009 are in PR #10 | SMTP configured; email and guardian end-to-end tests pass; trial expiry and access enforcement verified |
| 4. Learning Tutor and gamification | Curriculum-grounded tutor, offline/online provider adapters, adaptive practice, phases, milestones and achievements | Initial offline-GGUF tutor route/page and learner-owned milestone storage are in PR #10 | A configured model/provider passes end-to-end lessons; offline fallback, adaptive checks, progress and teacher review are tested |
| 5. Curriculum and study content | NCDC-aligned S1–S6 subjects/topics, concise summaries, worked examples, quizzes and revision | Existing curriculum service and study studio; audit task queued | Evidence-backed subject/class/topic coverage matrix; gaps clearly reported; no invented content |
| 6. Learning resources | Verified explainer video/resource catalogue by subject, level, topic and language | Validation service, learner API filters and curation rules added; catalogue currently has 0 verified records | Curate and independently review links, then test resource discovery, accessibility and low-bandwidth use |
| 7. School operations and feedback | Teacher workflows, assignments, messages, announcements, admin operations and feedback | Existing APIs plus revised structured feedback form in PR #10 | End-to-end staff/student journeys, permissions and feedback moderation verified |
| 8. Release readiness | Security/privacy review, performance, low-bandwidth/mobile, demo environment, test accounts, deployment and monitoring | CI and Vercel preview infrastructure exist; isolated tester DB and SMTP/provider setup remain open | Isolated synthetic tester data, complete regression/E2E suite, privacy review, production smoke test and rollback plan |

## Operational boundaries

- The connected Supabase project is mhs-staging, region eu-west-1; the current Vercel app uses its PostgreSQL connection. It is not an isolated demo database.
- Do not seed demo accounts into the database used by the live site. A separate Supabase project/branch requires a confirmed organization and any required cost approval.
- Public registration deliberately fails closed until SMTP is configured. Required environment variable names and setup are in docs/REGISTRATION_AND_TUTOR_SETUP.md.
- AI tutor inference remains unavailable until a GGUF model or approved online provider gateway is configured. Milestone tracking is independent of inference.
- Willy Dev stays disabled for scheduled coding until FreeLLMAPI has a public HTTPS endpoint and a supervised provider request passes.
- No production deployment is considered verified without live route/auth smoke tests. No demo credentials are published.


## Verified run update — 2027-01-01

- Repository inspection: default branch `main` remains at `54044816a568a656d3838b72436f7134bcb7e002`; latest 10-commit history was checked. Open draft PRs #3, #5, #7 and #29 remain open. New draft PR #30 is open from `fix/require-explicit-smtp-sender`.
- Production Vercel deployment `dpl_D7VUoRTMrSDxF4jezQki1MiQhHo3` was rechecked as READY, connected to main commit `54044816a568a656d3838b72436f7134bcb7e002`. Fresh read-only probes returned HTTP 200 for `/register`, `/login`, and `/api/health`; anonymous `/dashboard`, `/admin`, and `/tutor` resolved to the login page while preserving their requested destinations. Health reported PostgreSQL healthy (206.58 ms) and the in-memory cache healthy. No form was submitted and no authenticated learner data was accessed.
- A configuration gap was found in SMTP fallback: when `SMTP_FROM` was absent, the SMTP login username was silently reused as the sender. The documented configuration requires an explicit verified sender. PR #30 changes the fallback to an empty value so the existing required-setting guard fails closed, and adds a regression test that exercises missing `SMTP_FROM` while all other SMTP settings are present.
- PR #30 code commit: `5d17a5726fa0ba4456daab9ead4caefeb50e74b9`. Changed files: `mhs/api/auth_api.py` and `tests/test_registration_email_config.py`. The PR remains draft and unmerged.
- Exact-commit MHS push CI run #298 remained pending at the prior check; PR CI failed during pytest collection due to a misplaced parametrization decorator. The test layout was corrected; the rerun result is pending. Willy Dev PR workflow is also in progress; its `willy-dev.yml` explicitly skips the coding task for `pull_request` events and runs policy tests only. No test pass is claimed for PR #30 yet.
- Resend sender configuration, learner email verification, separate under-18 guardian approval, trial enforcement and AI-disabled defaults are unchanged. Production environment variables were not read or changed; no email was sent.
- NCDC official sources were rechecked. The secondary catalogue lists the 2025 aligned A-Level curriculum, subject syllabi and 2026 assessment guidelines; the 2026-07-27 NCDC assessment-guidelines announcement describes learning outcomes, assessment constructs, scoring rubrics and sample tasks. These remain source references for mapping, not evidence of complete MHS NCDC traceability.
- The 49-subject/222-topic structural audit remains incomplete against official subject/topic/subtopic/learning-outcome mapping and specialist review. The verified-resource catalogue remains at 0 curated links.
- No PR was merged, no production deployment or migration was performed, and no production student records were read or changed.
