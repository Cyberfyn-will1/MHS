import "dotenv/config";
import { eq, sql } from "drizzle-orm";
import { db, pool } from "./index";
import {
  subjects,
  topics,
  summaries,
  quizItems,
  flashcards,
} from "./schema";
import { slugify } from "../lib/utils";
import { OLEVEL_CORE_SUBJECTS } from "./curriculum/olevel-core";
import { OLEVEL_ELECTIVE_SUBJECTS } from "./curriculum/olevel-electives";
import { ALEVEL_SUBJECTS } from "./curriculum/alevel";
import { unpackTopic, type SubjectSeedSpec } from "./curriculum/types";
import {
  buildFlashcardsPayload,
  buildQuizItemsPayload,
  buildSummaryPayload,
} from "./curriculum/builder";

const ALL_SUBJECTS: SubjectSeedSpec[] = [
  ...OLEVEL_CORE_SUBJECTS,
  ...OLEVEL_ELECTIVE_SUBJECTS,
  ...ALEVEL_SUBJECTS,
];

async function seed() {
  console.log(`Seeding ${ALL_SUBJECTS.length} official UNEB S1–S6 subjects...`);

  let totalTopics = 0;
  let totalSummaries = 0;
  let totalQuizItems = 0;
  let totalFlashcards = 0;

  for (let sIdx = 0; sIdx < ALL_SUBJECTS.length; sIdx++) {
    const spec = ALL_SUBJECTS[sIdx];

    // Upsert subject by slug
    await db
      .insert(subjects)
      .values({
        slug: spec.slug,
        name: spec.name,
        code: spec.code,
        levelGroup: spec.levelGroup,
        paperType: spec.paperType,
        department: spec.department,
        iconName: spec.iconName,
        classesJson: spec.classes,
        description: spec.description,
        sortOrder: sIdx + 1,
      })
      .onConflictDoUpdate({
        target: subjects.slug,
        set: {
          name: spec.name,
          code: spec.code,
          levelGroup: spec.levelGroup,
          paperType: spec.paperType,
          department: spec.department,
          iconName: spec.iconName,
          classesJson: spec.classes,
          description: spec.description,
          sortOrder: sIdx + 1,
        },
      });

    const [subjectRow] = await db
      .select()
      .from(subjects)
      .where(eq(subjects.slug, spec.slug))
      .limit(1);

    if (!subjectRow) continue;

    // Fetch existing topics for this subject to remain fast & idempotent
    const existingTopics = await db
      .select()
      .from(topics)
      .where(eq(topics.subjectId, subjectRow.id));
    const existingMap = new Map<string, typeof topics.$inferSelect>();
    for (const row of existingTopics) {
      existingMap.set(`${row.classLevel}:${row.slug}`, row);
    }

    const summaryBatch: Array<typeof summaries.$inferInsert> = [];
    const quizBatch: Array<typeof quizItems.$inferInsert> = [];
    const cardBatch: Array<typeof flashcards.$inferInsert> = [];

    for (let tIdx = 0; tIdx < spec.topics.length; tIdx++) {
      const t = unpackTopic(spec.topics[tIdx]);
      const tSlug = slugify(t.title);
      const mapKey = `${t.classLevel}:${tSlug}`;
      const prefix = spec.code.replace(/[^A-Z0-9]/gi, "").toUpperCase();
      const competencyCode = `${prefix}-${t.classLevel}-T${t.term}-${tIdx + 1}`;
      const competencyStatement = `The learner applies ${t.title.toLowerCase()} (${t.keyTerms.slice(0, 2).join(", ")}) to diagnose and resolve realistic scenario challenges.`;

      let topicRow = existingMap.get(mapKey);
      let isNewTopic = false;

      if (!topicRow) {
        const [inserted] = await db
          .insert(topics)
          .values({
            subjectId: subjectRow.id,
            slug: tSlug,
            classLevel: t.classLevel,
            term: t.term,
            title: t.title,
            competencyCode,
            competencyStatement,
            contextLocation: t.location,
            orderIndex: tIdx + 1,
          })
          .onConflictDoNothing()
          .returning();

        if (inserted) {
          topicRow = inserted;
          isNewTopic = true;
        }
      }

      if (!topicRow) continue;
      totalTopics++;

      if (isNewTopic) {
        summaryBatch.push(buildSummaryPayload(spec, t, topicRow.id));
        quizBatch.push(...buildQuizItemsPayload(spec, t, topicRow.id));
        cardBatch.push(...buildFlashcardsPayload(spec, t, topicRow.id));
      } else {
        // Ensure summary/quiz/flashcards exist if previous seed was partial
        const [sumCount] = await db
          .select({ count: sql<number>`count(*)::int` })
          .from(summaries)
          .where(eq(summaries.topicId, topicRow.id));
        if ((sumCount?.count ?? 0) === 0) {
          summaryBatch.push(buildSummaryPayload(spec, t, topicRow.id));
        }
        const [qCount] = await db
          .select({ count: sql<number>`count(*)::int` })
          .from(quizItems)
          .where(eq(quizItems.topicId, topicRow.id));
        if ((qCount?.count ?? 0) === 0) {
          quizBatch.push(...buildQuizItemsPayload(spec, t, topicRow.id));
        }
        const [cCount] = await db
          .select({ count: sql<number>`count(*)::int` })
          .from(flashcards)
          .where(eq(flashcards.topicId, topicRow.id));
        if ((cCount?.count ?? 0) === 0) {
          cardBatch.push(...buildFlashcardsPayload(spec, t, topicRow.id));
        }
      }
    }

    if (summaryBatch.length > 0) {
      await db.insert(summaries).values(summaryBatch).onConflictDoNothing();
      totalSummaries += summaryBatch.length;
    }
    if (quizBatch.length > 0) {
      await db.insert(quizItems).values(quizBatch);
      totalQuizItems += quizBatch.length;
    }
    if (cardBatch.length > 0) {
      await db.insert(flashcards).values(cardBatch);
      totalFlashcards += cardBatch.length;
    }
  }

  const [finalSubj] = await db.select({ c: sql<number>`count(*)::int` }).from(subjects);
  const [finalTop] = await db.select({ c: sql<number>`count(*)::int` }).from(topics);
  const [finalSum] = await db.select({ c: sql<number>`count(*)::int` }).from(summaries);
  const [finalQuiz] = await db.select({ c: sql<number>`count(*)::int` }).from(quizItems);
  const [finalCards] = await db.select({ c: sql<number>`count(*)::int` }).from(flashcards);

  console.log(
    `Seed complete! Inserted this run: +${totalSummaries} summaries, +${totalQuizItems} quiz items, +${totalFlashcards} flashcards (scanned ${totalTopics} topics).`
  );
  console.log(
    `DB Totals → Subjects: ${finalSubj?.c}, Topics: ${finalTop?.c}, Summaries: ${finalSum?.c}, Quiz Items: ${finalQuiz?.c}, Flashcards: ${finalCards?.c}`
  );
}

seed()
  .catch((err) => {
    console.error("Seed error:", err);
    process.exit(1);
  })
  .finally(async () => {
    await pool.end();
  });
