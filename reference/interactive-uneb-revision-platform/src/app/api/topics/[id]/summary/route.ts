import { NextRequest, NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import {
  bookmarks,
  subjects,
  summaries,
  topicProgress,
  topics,
  userProfiles,
} from "@/db/schema";
import {
  buildProfileCookieOptions,
  getOrCreateProfile,
  readExistingProfile,
} from "@/lib/profile";

export const dynamic = "force-dynamic";

const patchSchema = z.object({
  status: z.enum(["in_progress", "mastered"]).optional(),
  personalNote: z.string().max(4000).optional(),
  bestScore: z.number().int().min(0).max(3).optional(),
});

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const topicId = Number(id);
    if (!Number.isInteger(topicId) || topicId <= 0) {
      return NextResponse.json({ error: "Invalid topic id." }, { status: 400 });
    }

    const [row] = await db
      .select({
        topic: topics,
        summary: summaries,
        subject: subjects,
      })
      .from(topics)
      .innerJoin(summaries, eq(summaries.topicId, topics.id))
      .innerJoin(subjects, eq(subjects.id, topics.subjectId))
      .where(eq(topics.id, topicId))
      .limit(1);

    if (!row) {
      return NextResponse.json({ error: "Summary not found." }, { status: 404 });
    }

    const profile = await readExistingProfile();
    let progress: typeof topicProgress.$inferSelect | null = null;
    let isBookmarked = false;

    if (profile) {
      const [pRows, bRows] = await Promise.all([
        db
          .select()
          .from(topicProgress)
          .where(
            and(
              eq(topicProgress.profileId, profile.id),
              eq(topicProgress.topicId, topicId)
            )
          )
          .limit(1),
        db
          .select({ id: bookmarks.id })
          .from(bookmarks)
          .where(
            and(
              eq(bookmarks.profileId, profile.id),
              eq(bookmarks.itemType, "topic"),
              eq(bookmarks.itemId, topicId)
            )
          )
          .limit(1),
      ]);
      progress = pRows[0] ?? null;
      isBookmarked = bRows.length > 0;

      // Record last-visited topic silently for instant "Continue Revision"
      await db
        .update(userProfiles)
        .set({
          lastSubjectSlug: row.subject.slug,
          lastTopicId: topicId,
          updatedAt: new Date(),
        })
        .where(eq(userProfiles.id, profile.id));
    }

    return NextResponse.json({
      topic: row.topic,
      subject: {
        id: row.subject.id,
        slug: row.subject.slug,
        name: row.subject.name,
        code: row.subject.code,
        department: row.subject.department,
        levelGroup: row.subject.levelGroup,
      },
      summary: {
        id: row.summary.id,
        topicId: row.summary.topicId,
        scenarioTitle: row.summary.scenarioTitle,
        scenarioContext: row.summary.scenarioContext,
        scenarioParameters: row.summary.scenarioParametersJson,
        keyConcepts: row.summary.keyConceptsJson,
        workedTask: row.summary.workedTask,
        workedSolution: row.summary.workedSolution,
        rubric: row.summary.rubricJson,
        pitfalls: row.summary.pitfallsJson,
        formulasOrRules: row.summary.formulasOrRulesJson,
        readTimeMinutes: row.summary.readTimeMinutes,
        imagePath: row.summary.imagePath,
      },
      progress: {
        status: progress?.status ?? "not_started",
        bestScore: progress?.bestScore ?? 0,
        personalNote: progress?.personalNote ?? "",
      },
      isBookmarked,
    });
  } catch (err) {
    console.error("GET /api/topics/[id]/summary error:", err);
    return NextResponse.json(
      { error: "Failed to load scenario summary." },
      { status: 500 }
    );
  }
}

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const topicId = Number(id);
    if (!Number.isInteger(topicId) || topicId <= 0) {
      return NextResponse.json({ error: "Invalid topic id." }, { status: 400 });
    }

    const body = await request.json();
    const parsed = patchSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid progress payload.", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const [topicExists] = await db
      .select({ id: topics.id })
      .from(topics)
      .where(eq(topics.id, topicId))
      .limit(1);

    if (!topicExists) {
      return NextResponse.json({ error: "Topic not found." }, { status: 404 });
    }

    const { profile, isNewCookie } = await getOrCreateProfile();
    const [existing] = await db
      .select()
      .from(topicProgress)
      .where(
        and(
          eq(topicProgress.profileId, profile.id),
          eq(topicProgress.topicId, topicId)
        )
      )
      .limit(1);

    const nextStatus = parsed.data.status ?? existing?.status ?? "in_progress";
    const nextNote =
      parsed.data.personalNote !== undefined
        ? parsed.data.personalNote
        : existing?.personalNote ?? "";
    const nextScore = Math.max(
      existing?.bestScore ?? 0,
      parsed.data.bestScore ?? (nextStatus === "mastered" ? 3 : 0)
    );

    let saved: typeof topicProgress.$inferSelect;
    if (existing) {
      const [u] = await db
        .update(topicProgress)
        .set({
          status: nextStatus,
          personalNote: nextNote,
          bestScore: nextScore,
          lastStudiedAt: new Date(),
        })
        .where(eq(topicProgress.id, existing.id))
        .returning();
      saved = u;
    } else {
      const [ins] = await db
        .insert(topicProgress)
        .values({
          profileId: profile.id,
          topicId,
          status: nextStatus,
          personalNote: nextNote,
          bestScore: nextScore,
          lastStudiedAt: new Date(),
        })
        .returning();
      saved = ins;
    }

    const res = NextResponse.json({
      progress: {
        status: saved.status,
        bestScore: saved.bestScore,
        personalNote: saved.personalNote,
      },
    });
    if (isNewCookie) {
      res.cookies.set(buildProfileCookieOptions(profile.id));
    }
    return res;
  } catch (err) {
    console.error("PATCH /api/topics/[id]/summary error:", err);
    return NextResponse.json(
      { error: "Failed to save topic progress." },
      { status: 500 }
    );
  }
}
