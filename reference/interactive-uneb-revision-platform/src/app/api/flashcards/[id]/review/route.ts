import { NextRequest, NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { flashcardProgress, flashcards } from "@/db/schema";
import { buildProfileCookieOptions, getOrCreateProfile } from "@/lib/profile";
import { computeSm2 } from "@/lib/utils";

export const dynamic = "force-dynamic";

const reviewSchema = z.object({
  rating: z.enum(["again", "hard", "good", "easy"]),
});

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const flashcardId = Number(id);
    if (!Number.isInteger(flashcardId) || flashcardId <= 0) {
      return NextResponse.json({ error: "Invalid flashcard ID." }, { status: 400 });
    }

    const body = await request.json();
    const parsed = reviewSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid rating." }, { status: 400 });
    }

    const [card] = await db
      .select({ id: flashcards.id })
      .from(flashcards)
      .where(eq(flashcards.id, flashcardId))
      .limit(1);

    if (!card) {
      return NextResponse.json({ error: "Flashcard not found." }, { status: 404 });
    }

    const { profile, isNewCookie } = await getOrCreateProfile();
    const [existing] = await db
      .select()
      .from(flashcardProgress)
      .where(
        and(
          eq(flashcardProgress.profileId, profile.id),
          eq(flashcardProgress.flashcardId, flashcardId)
        )
      )
      .limit(1);

    const sm2 = computeSm2(
      parsed.data.rating,
      existing?.easeFactor ?? 2.5,
      existing?.intervalDays ?? 0,
      existing?.repetitions ?? 0
    );

    let saved: typeof flashcardProgress.$inferSelect;
    if (existing) {
      const [u] = await db
        .update(flashcardProgress)
        .set({
          easeFactor: sm2.easeFactor,
          intervalDays: sm2.intervalDays,
          repetitions: sm2.repetitions,
          lastRating: parsed.data.rating,
          nextReviewAt: sm2.nextReviewAt,
          updatedAt: new Date(),
        })
        .where(eq(flashcardProgress.id, existing.id))
        .returning();
      saved = u;
    } else {
      const [ins] = await db
        .insert(flashcardProgress)
        .values({
          profileId: profile.id,
          flashcardId,
          easeFactor: sm2.easeFactor,
          intervalDays: sm2.intervalDays,
          repetitions: sm2.repetitions,
          lastRating: parsed.data.rating,
          nextReviewAt: sm2.nextReviewAt,
          updatedAt: new Date(),
        })
        .returning();
      saved = ins;
    }

    const res = NextResponse.json({
      progress: {
        easeFactor: saved.easeFactor,
        intervalDays: saved.intervalDays,
        repetitions: saved.repetitions,
        lastRating: saved.lastRating,
        nextReviewAt: saved.nextReviewAt,
      },
    });
    if (isNewCookie) {
      res.cookies.set(buildProfileCookieOptions(profile.id));
    }
    return res;
  } catch (err) {
    console.error("POST /api/flashcards/[id]/review error:", err);
    return NextResponse.json(
      { error: "Failed to record flashcard review." },
      { status: 500 }
    );
  }
}
