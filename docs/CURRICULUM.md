# Curriculum content (summaries, scenarios, quizzes)

Author: Newton Paul · Updated: 9 December 2026

Mengo Hub holds a UNEB-aligned topic bank. Each topic gives a learner a short
summary, key terms, the rule that matters, a worked example in steps, a harder
scenario that combines concepts, and an exam tip with the common mistake.

## What is in the bank

| Item | Count |
| --- | --- |
| Subjects | 49 (O-Level and A-Level) |
| Topics | 222 |
| Authored combined scenarios | 16 (2 for each of 8 core subjects) |
| Summary + practice per topic | 1 summary, 4 key terms, 2 worked scenarios |

Core subjects with authored combined scenarios: Mathematics, Physics,
Chemistry, Biology, English Language, Geography, History and Political
Education, and ICT.

## Where it comes from

- `reference/interactive-uneb-revision-platform/src/db/curriculum/`
  is the source of the topic tuples (class, term, title, location, actor,
  situation, principle, rule, key terms, solution, pitfall, metric, verb).
- `scripts/build_curriculum.mjs` converts those tuples into
  `data/curriculum/curriculum.json`. It reads only local files.
- `data/curriculum/challenges.json` holds the harder, combined scenarios.
  These were authored for this project.

Rebuild after changing the reference:

```bash
node scripts/build_curriculum.mjs
```

The server loads the JSON once at start-up and keeps it in memory, so reading a
summary never touches the database. `scripts/serve.py --status` prints the
count it loaded.

## Topic order and classes

The curriculum document places topics in the class and term where the syllabus
sequence teaches them. The study studio shows every topic by default and lets a
learner filter by class (S1 to S6). A class filter never hides a subject: if a
class has no topic, the studio falls back to the full list.

## How a summary is built

`mhs/services/curriculum.py` turns one topic into this shape:

1. **Scenario** — the real Ugandan situation, with place and actor.
2. **Summary** — the principle in one or two sentences.
3. **Key terms** — four syllabus terms an examiner expects.
4. **The rule** — formula or framework, with its expression.
5. **Worked example** — four to six steps: read the situation, name the rule,
   apply it, check the answer.
6. **Harder scenario** — the combined challenge with the examiner's tasks and a
   step-by-step solution, then the model answer.
7. **Exam tip** — the mistake that loses marks.
8. **Competency reference** — e.g. `PHY-S3-T1-3`, for planning and reporting.

## Practice sets

A practice set has six questions built from the topic bank:

- which rule or formula applies to this situation,
- which principle explains it,
- which key term belongs to the topic.

The answer key never leaves the server. It is stored in Redis (or the memory
cache) for one hour against the learner's account. When the learner submits,
the server marks the set, explains each answer, and stores the score in
`student_performance`.

## Adding content

1. Add or edit a topic in the reference files, or add a challenge to
   `data/curriculum/challenges.json`.
2. Rebuild `curriculum.json`.
3. Restart the server. `--status` must show the new count.
4. Open `/study?subject=<slug>` and read the topic.
