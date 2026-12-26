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

## Verified run update — 2026-12-26

- Production Vercel deployment is READY on main commit 54044816a568a656d3838b72436f7134bcb7e002. Deployment ID: dpl_D7VUoRTMrSDxF4jezQki1MiQhHo3.
- Live anonymous smoke checks: /register 200, /login 200, /api/health 200; /dashboard, /admin, and /tutor resolve to the login page with the requested destination retained. Health reported PostgreSQL healthy (about 204 ms) and in-memory cache healthy.
- PR #19 (registration email provider and SMTP validation) is merged as 7979ba18480fbb7c529c1f9d5afe65ad6d3add26. Production email provider variables remain unconfigured; public registration remains fail-closed.
- PR #21 (AI disabled by default until a model is verified) is merged as 54044816a568a656d3838b72436f7134bcb7e002. AI inference remains disabled; no model/provider supervised test has been completed.
- Phase 4 progression work is proposed in draft PR #29: server-derived milestone phases and prerequisite ordering. The exact-commit CI run is queued, so validation is not yet complete. The existing learner UI currently records lesson starts automatically; it does not yet provide evidence-based practice/mastery actions.
- The structural curriculum count remains 49 subjects and 222 topics. Official NCDC subject/topic/learning-outcome mapping and specialist review are not complete.
- The verified-resource catalogue still has 0 curated records.
- Open legacy draft PRs #3, #5 and #7 require current-main review; their existing descriptions and CI evidence are stale and must not be treated as current validation.
- No demo users were created, no production student records were accessed, no production deployment was initiated, and no migration was applied during this run.
