import { NextRequest, NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { quizAttempts } from "@/db/schema";
import { readExistingProfile } from "@/lib/profile";

export const dynamic = "force-dynamic";

export async function GET(
  _request: NextRequest,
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
      return NextResponse.json({ error: "Quiz not found." }, { status: 404 });
    }

    const [attempt] = await db
      .select()
      .from(quizAttempts)
      .where(
        and(eq(quizAttempts.id, attemptId), eq(quizAttempts.profileId, profile.id))
      )
      .limit(1);

    if (!attempt) {
      return NextResponse.json({ error: "Quiz not found." }, { status: 404 });
    }

    return NextResponse.json({ attempt });
  } catch (err) {
    console.error("GET /api/quizzes/[id] error:", err);
    return NextResponse.json({ error: "Failed to load quiz." }, { status: 500 });
  }
}

export async function DELETE(
  _request: NextRequest,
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
      return NextResponse.json({ error: "Unauthorized." }, { status: 404 });
    }

    const deleted = await db
      .delete(quizAttempts)
      .where(
        and(eq(quizAttempts.id, attemptId), eq(quizAttempts.profileId, profile.id))
      )
      .returning({ id: quizAttempts.id });

    if (deleted.length === 0) {
      return NextResponse.json({ error: "Quiz not found." }, { status: 404 });
    }

    return NextResponse.json({ deletedId: deleted[0].id });
  } catch (err) {
    console.error("DELETE /api/quizzes/[id] error:", err);
    return NextResponse.json(
      { error: "Failed to delete quiz attempt." },
      { status: 500 }
    );
  }
}
