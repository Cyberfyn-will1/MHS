import { NextRequest, NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import {
  quizAttempts,
  topicProgress,
  type QuizAnswerEntry,
} from "@/db/schema";
import { readExistingProfile } from "@/lib/profile";
import { computeCompetencyLevel, scoreStructuredResponse } from "@/lib/utils";

export const dynamic = "force-dynamic";

const answerEntrySchema = z.object({
  selectedOption: z.number().int().min(0).max(3).optional(),
  textResponse: z.string().max(6000).optional(),
  flagged: z.boolean().optional(),
  usedHint: z.boolean().optional(),
  selfScore: z.number().int().min(0).max(3).optional(),
});

const submitSchema = z.object({
  answers: z.record(z.string(), answerEntrySchema),
});

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const attemptId = Number(id);
    if (!Number.isInteger(attemptId) || attemptId <= 0) {
      return NextResponse.json({ error: "Invalid quiz ID." }, { status: 400 });
    }

    const profile = await readExistingProfile();
    if (!profile) {
      return NextResponse.json({ error: "Profile not found." }, { status: 404 });
    }

    const [attempt] = await db
      .select()
      .from(quizAttempts)
      .where(
        and(eq(quizAttempts.id, attemptId), eq(quizAttempts.profileId, profile.id))
      )
      .limit(1);

    if (!attempt) {
      return NextResponse.json({ error: "Quiz attempt not found." }, { status: 404 });
    }

    const body = await request.json();
    const parsed = submitSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid answers payload.", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const incoming = parsed.data.answers;
    const gradedAnswers: Record<string, QuizAnswerEntry> = {};
    let totalScore = 0;
    const topicBestMap = new Map<number, number[]>();

    for (const item of attempt.itemsSnapshotJson) {
      const prev = attempt.answersJson[item.itemKey] ?? {};
      const sub = incoming[item.itemKey] ?? {};
      const merged: QuizAnswerEntry = {
        ...prev,
        ...sub,
      };

      if (item.questionType === "scenario_mcq") {
        const isCorrect =
          merged.selectedOption !== undefined &&
          item.correctOptionIndex !== null &&
          merged.selectedOption === item.correctOptionIndex;
        merged.awardedScore = isCorrect ? item.maxScore : 0;
        merged.feedback = isCorrect
          ? "Outstanding (3/3): Correct scenario judgement applied to the problem."
          : merged.selectedOption === undefined
            ? "Unanswered (0/3): Review the model reasoning and UNEB rubric below."
            : "Needs review (0/3): Compare your chosen action against the verified scenario solution below.";
      } else {
        const text = merged.textResponse ?? "";
        const auto = scoreStructuredResponse(text, item.expectedKeywords);
        merged.matchedKeywords = auto.matchedKeywords;
        if (typeof merged.selfScore === "number") {
          merged.awardedScore = Math.max(0, Math.min(item.maxScore, merged.selfScore));
          merged.feedback = `Self-assessed with UNEB Rubric: ${merged.awardedScore}/${item.maxScore}. (Auto-check matched ${auto.matchedKeywords.length} key terms.)`;
        } else {
          merged.awardedScore = auto.score;
          merged.feedback = auto.feedback;
        }
      }

      const score = merged.awardedScore ?? 0;
      totalScore += score;
      gradedAnswers[item.itemKey] = merged;

      const list = topicBestMap.get(item.topicId) ?? [];
      list.push(score);
      topicBestMap.set(item.topicId, list);
    }

    const maxScore = attempt.itemsSnapshotJson.reduce(
      (acc, i) => acc + i.maxScore,
      0
    );
    const competencyLevel = computeCompetencyLevel(totalScore, maxScore);

    const [updated] = await db
      .update(quizAttempts)
      .set({
        answersJson: gradedAnswers,
        totalScore,
        maxScore,
        competencyLevel,
        status: "completed",
        completedAt: attempt.completedAt ?? new Date(),
      })
      .where(eq(quizAttempts.id, attempt.id))
      .returning();

    // Sync topic mastery progress from quiz results
    for (const [topicId, scores] of topicBestMap.entries()) {
      const avg = Math.round(scores.reduce((a, b) => a + b, 0) / scores.length);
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

      const best = Math.max(existing?.bestScore ?? 0, avg);
      const nextStatus: "in_progress" | "mastered" =
        existing?.status === "mastered" || avg >= 3 ? "mastered" : "in_progress";

      if (existing) {
        await db
          .update(topicProgress)
          .set({
            bestScore: best,
            status: nextStatus,
            lastStudiedAt: new Date(),
          })
          .where(eq(topicProgress.id, existing.id));
      } else {
        await db.insert(topicProgress).values({
          profileId: profile.id,
          topicId,
          bestScore: best,
          status: nextStatus,
          personalNote: "",
          lastStudiedAt: new Date(),
        });
      }
    }

    return NextResponse.json({ attempt: updated });
  } catch (err) {
    console.error("POST /api/quizzes/[id]/submit error:", err);
    return NextResponse.json(
      { error: "Failed to submit and grade quiz." },
      { status: 500 }
    );
  }
}
