import { NextRequest, NextResponse } from "next/server";
import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  bookmarks,
  flashcards,
  quizItems,
  subjects,
  topicProgress,
  topics,
} from "@/db/schema";
import { readExistingProfile } from "@/lib/profile";

export const dynamic = "force-dynamic";

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ slug: string }> }
) {
  try {
    const { slug } = await context.params;
    const [subject] = await db
      .select()
      .from(subjects)
      .where(eq(subjects.slug, slug))
      .limit(1);

    if (!subject) {
      return NextResponse.json({ error: "Subject not found." }, { status: 404 });
    }

    const subjectTopics = await db
      .select()
      .from(topics)
      .where(eq(topics.subjectId, subject.id))
      .orderBy(asc(topics.classLevel), asc(topics.term), asc(topics.orderIndex));

    const topicIds = subjectTopics.map((t) => t.id);
    const profile = await readExistingProfile();

    const quizCountMap = new Map<number, number>();
    const cardCountMap = new Map<number, number>();
    const progressMap = new Map<
      number,
      { status: "in_progress" | "mastered"; bestScore: number; hasNote: boolean }
    >();
    const bookmarkedSet = new Set<number>();

    if (topicIds.length > 0) {
      const [qCounts, cCounts] = await Promise.all([
        db
          .select({
            topicId: quizItems.topicId,
            count: sql<number>`count(*)::int`,
          })
          .from(quizItems)
          .where(inArray(quizItems.topicId, topicIds))
          .groupBy(quizItems.topicId),
        db
          .select({
            topicId: flashcards.topicId,
            count: sql<number>`count(*)::int`,
          })
          .from(flashcards)
          .where(inArray(flashcards.topicId, topicIds))
          .groupBy(flashcards.topicId),
      ]);

      for (const q of qCounts) quizCountMap.set(q.topicId, q.count);
      for (const c of cCounts) cardCountMap.set(c.topicId, c.count);

      if (profile) {
        const [pRows, bRows] = await Promise.all([
          db
            .select()
            .from(topicProgress)
            .where(
              and(
                eq(topicProgress.profileId, profile.id),
                inArray(topicProgress.topicId, topicIds)
              )
            ),
          db
            .select({ itemId: bookmarks.itemId })
            .from(bookmarks)
            .where(
              and(
                eq(bookmarks.profileId, profile.id),
                eq(bookmarks.itemType, "topic"),
                inArray(bookmarks.itemId, topicIds)
              )
            ),
        ]);

        for (const p of pRows) {
          progressMap.set(p.topicId, {
            status: p.status,
            bestScore: p.bestScore,
            hasNote: p.personalNote.trim().length > 0,
          });
        }
        for (const b of bRows) bookmarkedSet.add(b.itemId);
      }
    }

    return NextResponse.json({
      subject: {
        id: subject.id,
        slug: subject.slug,
        name: subject.name,
        code: subject.code,
        levelGroup: subject.levelGroup,
        paperType: subject.paperType,
        department: subject.department,
        iconName: subject.iconName,
        classes: subject.classesJson,
        description: subject.description,
      },
      topics: subjectTopics.map((t) => {
        const prog = progressMap.get(t.id);
        return {
          id: t.id,
          slug: t.slug,
          classLevel: t.classLevel,
          term: t.term,
          title: t.title,
          competencyCode: t.competencyCode,
          competencyStatement: t.competencyStatement,
          contextLocation: t.contextLocation,
          orderIndex: t.orderIndex,
          quizCount: quizCountMap.get(t.id) ?? 0,
          flashcardCount: cardCountMap.get(t.id) ?? 0,
          status: prog?.status ?? "not_started",
          bestScore: prog?.bestScore ?? 0,
          hasNote: prog?.hasNote ?? false,
          isBookmarked: bookmarkedSet.has(t.id),
        };
      }),
    });
  } catch (err) {
    console.error("GET /api/subjects/[slug]/topics error:", err);
    return NextResponse.json(
      { error: "Failed to load subject topics." },
      { status: 500 }
    );
  }
}
