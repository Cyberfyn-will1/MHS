import { NextRequest, NextResponse } from "next/server";
import { and, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import {
  bookmarks,
  flashcardProgress,
  quizAttempts,
  subjects,
  topicProgress,
  topics,
  userProfiles,
} from "@/db/schema";
import {
  buildProfileCookieOptions,
  getOrCreateProfile,
  toSafeProfile,
} from "@/lib/profile";

export const dynamic = "force-dynamic";

const patchPrefsSchema = z.object({
  displayName: z.string().trim().min(1).max(40).optional(),
  preferredClass: z.enum(["S1", "S2", "S3", "S4", "S5", "S6"]).optional(),
  pinnedSubjectSlugs: z.array(z.string().min(1)).max(60).optional(),
  theme: z.enum(["light", "dark"]).optional(),
  fontSize: z.enum(["sm", "base", "lg"]).optional(),
  density: z.enum(["comfortable", "compact"]).optional(),
  showHints: z.boolean().optional(),
  highlightTerms: z.boolean().optional(),
  autoExpandRubric: z.boolean().optional(),
  onboardingDone: z.boolean().optional(),
  lastSubjectSlug: z.string().nullable().optional(),
  lastTopicId: z.number().int().positive().nullable().optional(),
  lastMode: z.enum(["summary", "quiz", "flashcards"]).optional(),
});

export async function GET() {
  try {
    const { profile, isNewCookie } = await getOrCreateProfile();

    const [
      [masteredRow],
      [startedRow],
      [quizStats],
      [reviewedRow],
      [bookmarkCountRow],
      [catalogTotals],
    ] = await Promise.all([
      db
        .select({ c: sql<number>`count(*)::int` })
        .from(topicProgress)
        .where(
          and(
            eq(topicProgress.profileId, profile.id),
            eq(topicProgress.status, "mastered")
          )
        ),
      db
        .select({ c: sql<number>`count(*)::int` })
        .from(topicProgress)
        .where(eq(topicProgress.profileId, profile.id)),
      db
        .select({
          completedCount: sql<number>`count(*)::int`,
          totalScore: sql<number>`coalesce(sum(${quizAttempts.totalScore}), 0)::int`,
          maxScore: sql<number>`coalesce(sum(${quizAttempts.maxScore}), 0)::int`,
        })
        .from(quizAttempts)
        .where(
          and(
            eq(quizAttempts.profileId, profile.id),
            eq(quizAttempts.status, "completed")
          )
        ),
      db
        .select({ c: sql<number>`count(*)::int` })
        .from(flashcardProgress)
        .where(eq(flashcardProgress.profileId, profile.id)),
      db
        .select({ c: sql<number>`count(*)::int` })
        .from(bookmarks)
        .where(eq(bookmarks.profileId, profile.id)),
      db
        .select({
          subjects: sql<number>`(select count(*)::int from subjects)`,
          topics: sql<number>`(select count(*)::int from topics)`,
        })
        .from(sql`(select 1) as _t`),
    ]);

    let continueItem: {
      subjectSlug: string;
      subjectName: string;
      subjectCode: string;
      department: string;
      topicId: number;
      topicSlug: string;
      topicTitle: string;
      classLevel: string;
      mode: string;
    } | null = null;

    if (profile.lastTopicId) {
      const [row] = await db
        .select({
          subjectSlug: subjects.slug,
          subjectName: subjects.name,
          subjectCode: subjects.code,
          department: subjects.department,
          topicId: topics.id,
          topicSlug: topics.slug,
          topicTitle: topics.title,
          classLevel: topics.classLevel,
        })
        .from(topics)
        .innerJoin(subjects, eq(subjects.id, topics.subjectId))
        .where(eq(topics.id, profile.lastTopicId))
        .limit(1);

      if (row) {
        continueItem = { ...row, mode: profile.lastMode };
      }
    }

    const avgScoreOn3 =
      quizStats && quizStats.maxScore > 0
        ? Number(((quizStats.totalScore / quizStats.maxScore) * 3).toFixed(2))
        : null;

    const res = NextResponse.json({
      profile: toSafeProfile(profile),
      continueItem,
      stats: {
        masteredTopics: masteredRow?.c ?? 0,
        startedTopics: startedRow?.c ?? 0,
        completedQuizzes: quizStats?.completedCount ?? 0,
        avgUnebScore: avgScoreOn3,
        cardsReviewed: reviewedRow?.c ?? 0,
        bookmarksCount: bookmarkCountRow?.c ?? 0,
        totalSubjects: catalogTotals?.subjects ?? 0,
        totalTopics: catalogTotals?.topics ?? 0,
      },
    });

    if (isNewCookie) {
      res.cookies.set(buildProfileCookieOptions(profile.id));
    }
    return res;
  } catch (err) {
    console.error("GET /api/preferences error:", err);
    return NextResponse.json(
      { error: "Failed to load user preferences." },
      { status: 500 }
    );
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const body = await request.json();
    const parsed = patchPrefsSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid preferences payload.", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const { profile, isNewCookie } = await getOrCreateProfile();
    const d = parsed.data;

    const updateValues: Partial<typeof userProfiles.$inferInsert> = {
      updatedAt: new Date(),
    };
    if (d.displayName !== undefined) updateValues.displayName = d.displayName;
    if (d.preferredClass !== undefined) updateValues.preferredClass = d.preferredClass;
    if (d.pinnedSubjectSlugs !== undefined) {
      updateValues.pinnedSubjectSlugsJson = Array.from(new Set(d.pinnedSubjectSlugs));
    }
    if (d.theme !== undefined) updateValues.theme = d.theme;
    if (d.fontSize !== undefined) updateValues.fontSize = d.fontSize;
    if (d.density !== undefined) updateValues.density = d.density;
    if (d.showHints !== undefined) updateValues.showHints = d.showHints;
    if (d.highlightTerms !== undefined) updateValues.highlightTerms = d.highlightTerms;
    if (d.autoExpandRubric !== undefined) {
      updateValues.autoExpandRubric = d.autoExpandRubric;
    }
    if (d.onboardingDone !== undefined) updateValues.onboardingDone = d.onboardingDone;
    if (d.lastSubjectSlug !== undefined) updateValues.lastSubjectSlug = d.lastSubjectSlug;
    if (d.lastTopicId !== undefined) updateValues.lastTopicId = d.lastTopicId;
    if (d.lastMode !== undefined) updateValues.lastMode = d.lastMode;

    const [updated] = await db
      .update(userProfiles)
      .set(updateValues)
      .where(eq(userProfiles.id, profile.id))
      .returning();

    const res = NextResponse.json({
      profile: toSafeProfile(updated ?? profile),
    });
    if (isNewCookie) {
      res.cookies.set(buildProfileCookieOptions(profile.id));
    }
    return res;
  } catch (err) {
    console.error("PATCH /api/preferences error:", err);
    return NextResponse.json(
      { error: "Failed to save preferences." },
      { status: 500 }
    );
  }
}
