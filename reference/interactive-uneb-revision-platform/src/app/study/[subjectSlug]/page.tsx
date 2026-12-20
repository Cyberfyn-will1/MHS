import { notFound } from "next/navigation";
import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  bookmarks,
  flashcards,
  quizItems,
  subjects,
  topicProgress,
  topics,
  type ClassLevel,
} from "@/db/schema";
import { readExistingProfile } from "@/lib/profile";
import { StudyStudioClient } from "@/components/study/StudyStudioClient";
import type {
  StudioSubject,
  StudioTopic,
  StudyMode,
} from "@/components/study/types";

export const dynamic = "force-dynamic";

export default async function StudySubjectPage({
  params,
  searchParams,
}: {
  params: Promise<{ subjectSlug: string }>;
  searchParams: Promise<{
    class?: string;
    topic?: string;
    mode?: string;
    attempt?: string;
  }>;
}) {
  const { subjectSlug } = await params;
  const sp = await searchParams;

  const [subjectRow] = await db
    .select()
    .from(subjects)
    .where(eq(subjects.slug, subjectSlug))
    .limit(1);

  if (!subjectRow) {
    notFound();
  }

  const topicRows = await db
    .select()
    .from(topics)
    .where(eq(topics.subjectId, subjectRow.id))
    .orderBy(asc(topics.classLevel), asc(topics.term), asc(topics.orderIndex));

  const topicIds = topicRows.map((t) => t.id);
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

  const enrichedTopics: StudioTopic[] = topicRows.map((t) => {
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
  });

  const studioSubject: StudioSubject = {
    id: subjectRow.id,
    slug: subjectRow.slug,
    name: subjectRow.name,
    code: subjectRow.code,
    levelGroup: subjectRow.levelGroup,
    paperType: subjectRow.paperType,
    department: subjectRow.department,
    iconName: subjectRow.iconName,
    classes: subjectRow.classesJson,
    description: subjectRow.description,
  };

  const requestedClass = sp.class?.toUpperCase() as ClassLevel | undefined;
  const preferredFallback =
    profile && studioSubject.classes.includes(profile.preferredClass)
      ? profile.preferredClass
      : studioSubject.classes[0];
  let initialClass: ClassLevel =
    requestedClass && studioSubject.classes.includes(requestedClass)
      ? requestedClass
      : preferredFallback;

  let chosenTopic = sp.topic
    ? enrichedTopics.find(
        (t) =>
          t.slug === sp.topic &&
          (!requestedClass || t.classLevel === requestedClass)
      ) ?? enrichedTopics.find((t) => t.slug === sp.topic)
    : undefined;

  if (chosenTopic) {
    initialClass = chosenTopic.classLevel;
  } else {
    chosenTopic =
      enrichedTopics.find((t) => t.classLevel === initialClass) ??
      enrichedTopics[0];
  }

  const initialMode: StudyMode =
    sp.mode === "quiz" || sp.mode === "flashcards" ? sp.mode : "summary";

  const parsedAttempt = sp.attempt ? Number(sp.attempt) : NaN;
  const initialAttemptId =
    Number.isInteger(parsedAttempt) && parsedAttempt > 0 ? parsedAttempt : null;

  return (
    <StudyStudioClient
      subject={studioSubject}
      initialTopics={enrichedTopics}
      initialClass={initialClass}
      initialTopicId={chosenTopic?.id ?? 0}
      initialMode={initialMode}
      initialAttemptId={initialAttemptId}
    />
  );
}
