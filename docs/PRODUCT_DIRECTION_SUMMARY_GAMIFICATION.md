# MHS Product Direction: Summary-First Learning and Earned Play

Status: Product requirements recorded on 2026-12-21. This document is a design constraint, not a claim that the features are implemented.

## 1. Summary-first learning

- MHS must present concise, structured study summaries rather than full textbook-style notes.
- A topic summary should prioritize the learning goal, plain-language explanation, key ideas and terms, a worked example where the verified source data supports one, common misconceptions or exam pitfalls, and short recall/practice prompts.
- Keep the original source and curriculum mapping traceable. Never generate missing syllabus facts, citations, examples, or answers and present them as verified.
- Learners should be able to review a topic quickly on low-end phones and weak connections. Avoid long unbroken text, unnecessary media autoplay, and large downloads.
- A summary must not be padded into a full set of notes. Additional depth should be optional and broken into small, purposeful sections.

## 2. Earned game access

The planned FPS game may be integrated as an optional gamification feature. Its own gameplay, moderation, safety, and access rules will be specified separately before implementation.

Initial product rule:
- Learners may earn a limited number of game sessions for a day by completing meaningful learning actions in MHS.
- Eligible actions must be defined by teachers or school administrators and should reward genuine learning activity (for example, completing assigned practice or revision), not merely opening pages or spending time online.
- Daily limits must be enforced server-side and must not be bypassable by editing browser state.
- A learner should always be able to access essential study materials and complete schoolwork without playing the game.
- The game must not interrupt lessons, assessments, or other school responsibilities.
- Do not use manipulative streak pressure, random rewards designed to induce repeated play, paid boosts, or public comparisons of student activity.
- Provide clear explanations of how access is earned, when the allowance resets, and what happens when the limit is reached.
- Collect only the minimum gameplay data needed to enforce the rules. Do not sell student data or use it for advertising.

## 3. Healthy return-to-learning workflow

MHS should give learners useful reasons to return, not engagement tricks:
- Resume the last topic or unfinished practice set.
- Show a small, honest revision target based on real activity and teacher-assigned work.
- Suggest spaced review of topics the learner has previously studied or missed in practice.
- Give clear progress feedback without shaming learners or fabricating streaks, scores, or mastery.
- Notify learners only when there is a relevant assignment, teacher message, due date, or genuinely useful revision reminder.
- Allow school staff to configure reminders and quiet hours.

## 4. Dashboard and workflow quality

- Dashboards must remain role-specific and show real, permission-filtered data.
- Student dashboards should make the next useful learning action obvious without overwhelming the learner.
- Teacher dashboards should prioritize class work, marking, learner support, and actionable progress.
- Administration dashboards should prioritize school operations, data quality, permissions, and auditability.
- Visual changes must preserve responsive behaviour, keyboard access, readable contrast, dark mode, and low-bandwidth performance.

## 5. Release and persistence rules

- Treat these requirements as a product backlog until code, tests, and review evidence demonstrate implementation.
- Build small, independently testable changes behind existing authorization boundaries.
- Do not deploy until database persistence, migrations, authentication, authorization, privacy, and end-to-end workflows have been verified.
- Use synthetic records in staging only. Never seed public demo accounts with reusable credentials.
