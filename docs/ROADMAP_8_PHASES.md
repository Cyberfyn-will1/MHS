# MHS eight-phase delivery roadmap

This roadmap tracks deliverables from repository and deployment evidence. A phase is not complete merely because a page or route exists.

| Phase | Scope | Current evidence | Exit criteria |
|---|---|---|---|
| 1. Platform foundation | Flask/Vercel routing, PostgreSQL/Supabase, authentication, sessions, security, CI | Production login route and Supabase PostgreSQL project exist; CI and routing fixes are in main | Production auth journey, migrations, security checks and health routes verified |
| 2. Role dashboards | Student, teacher, admin and staff dashboards; responsive shared shell; compact navigation | Dashboard/admin refinements carried in PR #9 and PR #10 | All role journeys tested with synthetic accounts; every navigation action opens the intended page |
| 3. Registration and trials | Learner signup, email verification, guardian approval, 14-day trial and expiry | Registration page/API and migration 009 are in PR #10 | SMTP configured; email and guardian end-to-end tests pass; trial expiry and access enforcement verified |
| 4. Learning Tutor and gamification | Curriculum-grounded tutor, offline/online provider adapters, adaptive practice, phases, milestones and achievements | Initial offline-GGUF tutor route/page and learner-owned milestone storage are in PR #10; PR #29 adds server-owned milestone ordering and endpoint checks | A configured model/provider passes end-to-end lessons; offline fallback, evidence-based practice/mastery, progress and teacher review are tested |
| 5. Curriculum and study content | NCDC-aligned S1–S6 subjects/topics, concise summaries, worked examples, quizzes and revision | Existing curriculum service and study studio; 49 subjects and 222 topics structurally audited | Evidence-backed subject/class/topic/learning-outcome coverage matrix; specialist review; gaps clearly reported; no invented content |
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

## Verified run update — 2026-12-28

- GitHub default branch remains main at 54044816a568a656d3838b72436f7134bcb7e002. Repository push permission is confirmed. PR #29 remains open, draft and mergeable; its feature branch is feat/tutor-ordered-milestone-progression.
- Production Vercel deployment dpl_D7VUoRTMrSDxF4jezQki1MiQhHo3 is READY and tied to main commit 54044816a568a656d3838b72436f7134bcb7e002.
- Live route checks: /register and /login returned 200 with their expected page content; /api/health returned 200 with PostgreSQL healthy (about 200.7 ms) and in-memory cache healthy. Anonymous requests to /dashboard, /admin and /tutor resolved to the sign-in page. No authenticated role journey was performed.
- PR #29 commit 4c5c1684a8001e4c2bb28548bf9b179270560f25 passed MHS push CI run 52060897269 and PR CI run 52060903612. The PR workflow job completed all steps, including disposable CI database bootstrap, compilation and the regression suite. Willy Dev policy run 52060903541 also passed; no coding-agent inference ran.
- Source review found the milestone endpoint accepted arbitrary subject/topic labels even though the tutor itself is grounded in the local curriculum topic bank. A follow-on validation now checks the submitted subject and topic against that bank before querying or writing learner progress. New tests cover unknown subjects and unknown topics.
- Structural curriculum coverage remains 49 subjects and 222 topics; this is not official NCDC completeness. The official secondary catalogue includes the aligned A-Level curriculum announcement (8 October 2025) and advanced-secondary assessment guidelines (27 July 2026). Subject/topic/learning-outcome mapping and subject-specialist review remain outstanding.
- The resource catalogue remains at 0 curated records. Production signup remains fail-closed pending production email delivery configuration. AI inference remains disabled. Willy Dev coding remains disabled pending public HTTPS reachability and supervised provider verification.
- No student rows were queried or changed; no demo accounts, migrations or production deployments were performed.


## Verified run update — 2026-12-30

- Re-inspected repository metadata: default branch is main at 54044816a568a656d3838b72436f7134bcb7e002; GitHub reports push permission. PR #29 remains open, draft and mergeable at head 2f4be17738367b5acc536f6157d7c23d1203dfd7. Other open draft PRs #3, #5 and #7 remain unmerged.
- Exact-commit CI for PR #29 commit 2f4be17738367b5acc536f6157d7c23d1203dfd7 completed successfully: push run 52458627611, PR run 52458633142, and Willy Dev policy run 52458633022. The PR CI job completed disposable database bootstrap, compilation and regression suite. No scheduled Willy Dev coding inference was run.
- Vercel project mengo-hub-school reports production deployment dpl_D7VUoRTMrSDxF4jezQki1MiQhHo3 READY, connected to main commit 54044816a568a656d3838b72436f7134bcb7e002. A fresh route probe was not available in this run; previous anonymous route evidence remains dated 2026-12-28 and must not be represented as a new 2026-12-30 smoke test.
- Current source review confirms the main branch still does not include PR #29's milestone progression changes; they remain draft-only. The feature branch adds server-derived phases, prerequisite ordering and validation against the local curriculum subject/topic bank.
- NCDC's secondary catalogue was rechecked on 2026-12-30. It lists the aligned A-Level Curriculum 2025, subject syllabi and 2026 assessment guidelines. The 2026-07-27 NCDC announcement says advanced-secondary assessment guidance covers learning outcomes, assessment constructs, scoring rubrics and sample tasks. These sources support future mapping but do not establish MHS coverage. The 49-subject/222-topic structural audit still needs subject-by-subject, topic/subtopic and learning-outcome traceability with specialist review.
- The resource catalogue remains at 0 curated verified links. Production signup remains fail-closed until production email delivery is configured. AI inference remains disabled. Willy Dev coding remains disabled pending public HTTPS reachability and supervised provider verification.
- No production student records were queried or changed, no demo accounts were seeded, no migration or deployment was performed, and no PR was merged.


### Additional production route probe — 2026-12-30

- Live fetches to /register, /login and /api/health returned HTTP 200. The registration page rendered the learner signup form and states that under-18 learners require parent/guardian approval.
- Anonymous requests to /dashboard, /admin and /tutor resolved to the sign-in page with the original requested destination preserved in the login URL. This confirms anonymous gating only; no authenticated role journey was tested.
- /api/health returned status=ok, PostgreSQL ok=true with 205.25 ms reported latency, and the in-memory cache healthy.
- The probes were read-only. No registration form was submitted, no login was attempted, and no student records were accessed.

## Verified run update — 2026-12-31

- Repository metadata rechecked: default branch is main at 54044816a568a656d3838b72436f7134bcb7e002; repository push permission is present. PR #29 remains open, draft and mergeable; head before this documentation update was af9817b8087b8a5ad4b77af94bf651e744a5d64d. Other open draft PRs are #3, #5 and #7.
- PR #29 feature-code commit 2f4be17738367b5acc536f6157d7c23d1203dfd7 passed MHS push CI #286 and PR CI #287. The subsequent documentation-only branch head af9817b8087b8a5ad4b77af94bf651e744a5d64d also passed MHS push CI #291 and PR CI #292, plus Willy Dev policy #94. The scheduled main-branch MHS CI #293 passed on 54044816a568a656d3838b72436f7134bcb7e002. No Willy Dev coding inference ran.
- Vercel project mengo-hub-school has production deployment dpl_D7VUoRTMrSDxF4jezQki1MiQhHo3 in READY state, connected to main commit 54044816a568a656d3838b72436f7134bcb7e002.
- Fresh read-only production probes on 2026-12-31: /register and /login returned HTTP 200 with their respective page content; /api/health returned HTTP 200 with PostgreSQL healthy (203.47 ms) and in-memory cache healthy. Anonymous /dashboard, /admin and /tutor requests resolved to login.html while preserving the requested destination. No form was submitted, no account authenticated and no student records were accessed.
- NCDC's secondary catalogue was rechecked on 2026-12-31. It lists 273 catalogue entries overall and includes the 2025 aligned A-Level syllabus, 2026 assessment framework and subject assessment guidelines. NCDC's 2026-07-27 announcement describes learning outcomes, assessment constructs, scoring rubrics and sample assessment tasks. The official curriculum materials also specify 11 compulsory subjects plus one elective for S1–S2, and seven compulsory subjects plus up to two electives for S3–S4. These sources inform the mapping plan; they do not establish MHS syllabus completeness.
- MHS remains at 49 subjects and 222 topics in its structural audit; official NCDC subject/topic/subtopic/learning-outcome mapping and subject-specialist review remain outstanding. The resource catalogue still has 0 curated verified links.
- Production registration remains fail-closed pending production email delivery configuration; under-18 guardian approval remains separate. AI inference remains disabled pending an actual model/provider and supervised test. Willy Dev coding remains disabled pending public HTTPS reachability and a supervised provider test.
- No production deployment, database migration, student-account creation, production student-record access/change, or PR merge was performed.
