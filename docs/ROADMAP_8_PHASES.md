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

## Verified run update — 2026-12-27

- Latest observed production deployment is READY on main commit 54044816a568a656d3838b72436f7134bcb7e002. Deployment ID: dpl_D7VUoRTMrSDxF4jezQki1MiQhHo3.
- Live uncached page checks: /register and /login show expected learner registration/sign-in content; /api/health reports status ok, PostgreSQL healthy (about 199 ms), and in-memory cache healthy; /dashboard, /admin and /tutor resolve to the login page with the requested destination retained. These are anonymous-only checks; no authenticated role journeys were exercised.
- PR #29 initial head passed MHS CI run 51905220973 and Willy Dev policy run 51905220893. Review found that its first endpoint implementation rejected all later milestones before reading existing learner milestones. The handler was corrected and endpoint regression tests were added.
- The first CI run for the correction failed because the tests patched tutor_api.current_user but login_required resolves current_user in mhs.auth. The test harness is being corrected to patch the authentication module dependency as well; the endpoint logic itself compiled successfully. Fresh CI is required after this test fix.
- Supabase mhs-staging project fhvjtyfmleayqhxtjjhj is ACTIVE_HEALTHY. All three registration/tutor tables exist and have RLS enabled. The Supabase migration registry currently lists nine earlier migrations but does not show an entry named 009_public_registration; reconcile this history discrepancy before relying on migration-history completeness. No schema changes were made.
- Supabase advisory scan reports seven sets of duplicate indexes on existing tables; no changes were made because this database is shared with the live application.
- NCDC's current secondary catalogue includes 2025 A-Level subject syllabi and July 2026 advanced-secondary assessment framework/guidelines. Official subject/topic/learning-outcome mapping and subject-specialist review remain outstanding.
- Structural curriculum count remains 49 subjects and 222 topics; the verified-resource catalogue remains at 0 curated records.
- Public signup remains fail-closed pending production email-provider configuration. AI inference remains disabled. Willy Dev coding remains disabled pending public HTTPS provider reachability and supervised verification.
- No demo accounts were created, no production student records were accessed, no production deployment was initiated, and no database migration was applied.
