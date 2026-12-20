import { NextRequest, NextResponse } from "next/server";
import { and, asc, eq, inArray, isNull, or } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import {
  bookmarks,
  flashcardProgress,
  flashcards,
  subjects,
  topics,
  type ClassLevel,
} from "@/db/schema";
import {
  buildProfileCookieOptions,
  getOrCreateProfile,
  readExistingProfile,
} from "@/lib/profile";

export const dynamic = "force-dynamic";

const createCardSchema = z.object({
  topicId: z.number().int().positive(),
  scenarioPrompt: z.string().min(10).max(1200),
  taskQuestion: z.string().min(5).max(500),
  hint: z.string().max(400).default("Link scenario facts to the core principle."),
  answerText: z.string().min(10).max(2000),
  principle: z.string().min(3).max(400),
  examinerTip: z
    .string()
    .max(400)
    .default("State evidence from the scenario before concluding."),
  difficulty: z.enum(["basic", "moderate", "outstanding"]).default("moderate"),
});

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const topicIdParam = searchParams.get("topicId");
    const subjectSlug = searchParams.get("subjectSlug");
    const classLevel = searchParams.get("class")?.toUpperCase();
    const filter = searchParams.get("filter") ?? "all"; // all | due | bookmarked

    const profile = await readExistingProfile();
    let targetTopics: Array<{ id: number; title: string; classLevel: ClassLevel }> = [];

    if (topicIdParam) {
      const tid = Number(topicIdParam);
      if (Number.isInteger(tid) && tid > 0) {
        const rows = await db
          .select({ id: topics.id, title: topics.title, classLevel: topics.classLevel })
          .from(topics)
          .where(eq(topics.id, tid));
        targetTopics = rows;
      }
    } else if (subjectSlug) {
      const [subj] = await db
        .select({ id: subjects.id })
        .from(subjects)
        .where(eq(subjects.slug, subjectSlug))
        .limit(1);
      if (subj) {
        const validClass =
          classLevel && ["S1", "S2", "S3", "S4", "S5", "S6"].includes(classLevel)
            ? (classLevel as ClassLevel)
            : null;
        targetTopics = await db
          .select({ id: topics.id, title: topics.title, classLevel: topics.classLevel })
          .from(topics)
          .where(
            validClass
              ? and(eq(topics.subjectId, subj.id), eq(topics.classLevel, validClass))
              : eq(topics.subjectId, subj.id)
          )
          .orderBy(asc(topics.orderIndex));
      }
    }

    if (targetTopics.length === 0) {
      return NextResponse.json({ flashcards: [] });
    }

    const topicMap = new Map(targetTopics.map((t) => [t.id, t]));
    const topicIds = targetTopics.map((t) => t.id);

    const visibilityCondition = profile
      ? or(
          isNull(flashcards.createdByProfileId),
          eq(flashcards.createdByProfileId, profile.id)
        )
      : isNull(flashcards.createdByProfileId);

    const cards = await db
      .select()
      .from(flashcards)
      .where(and(inArray(flashcards.topicId, topicIds), visibilityCondition))
      .orderBy(asc(flashcards.id));

    const progMap = new Map<number, typeof flashcardProgress.$inferSelect>();
    const bookmarkedSet = new Set<number>();

    if (profile && cards.length > 0) {
      const cardIds = cards.map((c) => c.id);
      const [pRows, bRows] = await Promise.all([
        db
          .select()
          .from(flashcardProgress)
          .where(
            and(
              eq(flashcardProgress.profileId, profile.id),
              inArray(flashcardProgress.flashcardId, cardIds)
            )
          ),
        db
          .select({ itemId: bookmarks.itemId })
          .from(bookmarks)
          .where(
            and(
              eq(bookmarks.profileId, profile.id),
              eq(bookmarks.itemType, "flashcard"),
              inArray(bookmarks.itemId, cardIds)
            )
          ),
      ]);
      for (const p of pRows) progMap.set(p.flashcardId, p);
      for (const b of bRows) bookmarkedSet.add(b.itemId);
    }

    const now = Date.now();
    const enriched = cards
      .map((c) => {
        const p = progMap.get(c.id);
        const t = topicMap.get(c.topicId)!;
        const isDue = !p || new Date(p.nextReviewAt).getTime() <= now;
        const isBookmarked = bookmarkedSet.has(c.id);
        return {
          id: c.id,
          topicId: c.topicId,
          topicTitle: t.title,
          classLevel: t.classLevel,
          scenarioPrompt: c.scenarioPrompt,
          taskQuestion: c.taskQuestion,
          hint: c.hint,
          answerText: c.answerText,
          principle: c.principle,
          examinerTip: c.examinerTip,
          difficulty: c.difficulty,
          isCustom: Boolean(c.createdByProfileId),
          isBookmarked,
          isDue,
          progress: p
            ? {
                easeFactor: p.easeFactor,
                intervalDays: p.intervalDays,
                repetitions: p.repetitions,
                lastRating: p.lastRating,
                nextReviewAt: p.nextReviewAt,
              }
            : null,
        };
      })
      .filter((c) => {
        if (filter === "due") return c.isDue;
        if (filter === "bookmarked") return c.isBookmarked;
        return true;
      });

    return NextResponse.json({ flashcards: enriched });
  } catch (err) {
    console.error("GET /api/flashcards error:", err);
    return NextResponse.json(
      { error: "Failed to load flashcards." },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const parsed = createCardSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid flashcard fields.", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const [topic] = await db
      .select()
      .from(topics)
      .where(eq(topics.id, parsed.data.topicId))
      .limit(1);

    if (!topic) {
      return NextResponse.json({ error: "Topic not found." }, { status: 404 });
    }

    const { profile, isNewCookie } = await getOrCreateProfile();
    const [created] = await db
      .insert(flashcards)
      .values({
        topicId: topic.id,
        scenarioPrompt: parsed.data.scenarioPrompt.trim(),
        taskQuestion: parsed.data.taskQuestion.trim(),
        hint: parsed.data.hint.trim() || "Connect the scenario clue to the concept.",
        answerText: parsed.data.answerText.trim(),
        principle: parsed.data.principle.trim(),
        examinerTip: parsed.data.examinerTip.trim(),
        difficulty: parsed.data.difficulty,
        createdByProfileId: profile.id,
      })
      .returning();

    const res = NextResponse.json(
      {
        flashcard: {
          ...created,
          topicTitle: topic.title,
          classLevel: topic.classLevel,
          isCustom: true,
          isBookmarked: false,
          isDue: true,
          progress: null,
        },
      },
      { status: 201 }
    );
    if (isNewCookie) {
      res.cookies.set(buildProfileCookieOptions(profile.id));
    }
    return res;
  } catch (err) {
    console.error("POST /api/flashcards error:", err);
    return NextResponse.json(
      { error: "Failed to create scenario flashcard." },
      { status: 500 }
    );
  }
}
