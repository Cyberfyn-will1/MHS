import { NextRequest, NextResponse } from "next/server";
import { and, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import {
  quizAttempts,
  quizItems,
  subjects,
  topicProgress,
  topics,
  userProfiles,
  type ClassLevel,
} from "@/db/schema";
import { buildProfileCookieOptions, getOrCreateProfile } from "@/lib/profile";
import { buildQuizSnapshotItems } from "@/lib/scenario-engine";

export const dynamic = "force-dynamic";

const generateSchema = z.object({
  subjectSlug: z.string().min(1),
  classLevel: z.enum(["S1", "S2", "S3", "S4", "S5", "S6", "ALL"]).default("ALL"),
  topicIds: z.array(z.number().int().positive()).optional(),
  difficulty: z.enum(["basic", "moderate", "outstanding", "mixed"]).default("mixed"),
  questionFormat: z
    .enum(["scenario_mcq", "scenario_structured", "mixed"])
    .default("mixed"),
  questionCount: z.number().int().min(1).max(15).default(5),
  timed: z.boolean().default(true),
  weakTopicsOnly: z.boolean().default(false),
  generateVariants: z.boolean().default(false),
});

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const parsed = generateSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid quiz configuration.", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const cfg = parsed.data;
    const [subject] = await db
      .select()
      .from(subjects)
      .where(eq(subjects.slug, cfg.subjectSlug))
      .limit(1);

    if (!subject) {
      return NextResponse.json({ error: "Subject not found." }, { status: 404 });
    }

    const { profile, isNewCookie } = await getOrCreateProfile();

    // Determine eligible topics
    let subjectTopics = await db
      .select()
      .from(topics)
      .where(
        cfg.classLevel !== "ALL"
          ? and(
              eq(topics.subjectId, subject.id),
              eq(topics.classLevel, cfg.classLevel as ClassLevel)
            )
          : eq(topics.subjectId, subject.id)
      );

    if (cfg.topicIds && cfg.topicIds.length > 0) {
      const requestedSet = new Set(cfg.topicIds);
      const filtered = subjectTopics.filter((t) => requestedSet.has(t.id));
      if (filtered.length > 0) subjectTopics = filtered;
    }

    if (cfg.weakTopicsOnly && subjectTopics.length > 0) {
      const progRows = await db
        .select()
        .from(topicProgress)
        .where(
          and(
            eq(topicProgress.profileId, profile.id),
            inArray(
              topicProgress.topicId,
              subjectTopics.map((t) => t.id)
            )
          )
        );
      const masteredIds = new Set(
        progRows.filter((p) => p.status === "mastered").map((p) => p.topicId)
      );
      const unmastered = subjectTopics.filter((t) => !masteredIds.has(t.id));
      if (unmastered.length > 0) {
        subjectTopics = unmastered;
      }
    }

    // Fallback to all topics of the subject if filter matched none
    if (subjectTopics.length === 0) {
      subjectTopics = await db
        .select()
        .from(topics)
        .where(eq(topics.subjectId, subject.id));
    }

    if (subjectTopics.length === 0) {
      return NextResponse.json(
        { error: "No syllabus topics found for this subject." },
        { status: 404 }
      );
    }

    const topicMap = new Map(subjectTopics.map((t) => [t.id, t]));
    const rawItems = await db
      .select()
      .from(quizItems)
      .where(inArray(quizItems.topicId, Array.from(topicMap.keys())));

    // Apply format & difficulty filter gracefully (widen only if 0 match)
    let filtered = rawItems.filter((item) => {
      if (cfg.questionFormat !== "mixed" && item.questionType !== cfg.questionFormat) {
        return false;
      }
      if (cfg.difficulty !== "mixed" && item.difficulty !== cfg.difficulty) {
        return false;
      }
      return true;
    });

    if (filtered.length === 0 && cfg.questionFormat !== "mixed") {
      filtered = rawItems.filter((item) => item.questionType === cfg.questionFormat);
    }
    if (filtered.length === 0 && cfg.difficulty !== "mixed") {
      filtered = rawItems.filter((item) => item.difficulty === cfg.difficulty);
    }
    if (filtered.length === 0) {
      filtered = rawItems;
    }

    const sourceRows = filtered.map((row) => {
      const t = topicMap.get(row.topicId)!;
      return {
        ...row,
        topicTitle: t.title,
        classLevel: t.classLevel,
      };
    });

    const snapshots = buildQuizSnapshotItems(
      sourceRows,
      cfg.questionCount,
      cfg.generateVariants
    );

    const maxScore = snapshots.reduce((acc, s) => acc + s.maxScore, 0);
    // Realistic UNEB scenario timing: 2 min for MCQ, 4 min for Structured AOI
    const timeLimitSeconds = cfg.timed
      ? snapshots.reduce(
          (acc, s) => acc + (s.questionType === "scenario_structured" ? 240 : 120),
          0
        )
      : null;

    const scopeLabel =
      subjectTopics.length === 1
        ? subjectTopics[0].title
        : cfg.classLevel !== "ALL"
          ? `${cfg.classLevel} ${subject.name} (${subjectTopics.length} topics)`
          : `${subject.name} Full Syllabus`;

    const [created] = await db
      .insert(quizAttempts)
      .values({
        profileId: profile.id,
        subjectId: subject.id,
        classLevel: cfg.classLevel,
        title: `${scopeLabel} · ${snapshots.length} Scenarios`,
        difficulty: cfg.difficulty,
        questionFormat: cfg.questionFormat,
        timeLimitSeconds,
        status: "in_progress",
        itemsSnapshotJson: snapshots,
        answersJson: {},
        totalScore: 0,
        maxScore,
        competencyLevel: null,
      })
      .returning();

    await db
      .update(userProfiles)
      .set({
        lastSubjectSlug: subject.slug,
        lastMode: "quiz",
        updatedAt: new Date(),
      })
      .where(eq(userProfiles.id, profile.id));

    const res = NextResponse.json({ attempt: created }, { status: 201 });
    if (isNewCookie) {
      res.cookies.set(buildProfileCookieOptions(profile.id));
    }
    return res;
  } catch (err) {
    console.error("POST /api/quizzes/generate error:", err);
    return NextResponse.json(
      { error: "Failed to generate scenario quiz." },
      { status: 500 }
    );
  }
}
