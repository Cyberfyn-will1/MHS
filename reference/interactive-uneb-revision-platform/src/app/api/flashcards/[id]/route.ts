import { NextRequest, NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { flashcards } from "@/db/schema";
import { readExistingProfile } from "@/lib/profile";

export const dynamic = "force-dynamic";

export async function DELETE(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const cardId = Number(id);
    if (!Number.isInteger(cardId) || cardId <= 0) {
      return NextResponse.json({ error: "Invalid card ID." }, { status: 400 });
    }

    const profile = await readExistingProfile();
    if (!profile) {
      return NextResponse.json({ error: "Unauthorized." }, { status: 403 });
    }

    const deleted = await db
      .delete(flashcards)
      .where(
        and(
          eq(flashcards.id, cardId),
          eq(flashcards.createdByProfileId, profile.id)
        )
      )
      .returning({ id: flashcards.id });

    if (deleted.length === 0) {
      return NextResponse.json(
        { error: "Custom flashcard not found or cannot delete official card." },
        { status: 404 }
      );
    }

    return NextResponse.json({ deletedId: deleted[0].id });
  } catch (err) {
    console.error("DELETE /api/flashcards/[id] error:", err);
    return NextResponse.json(
      { error: "Failed to delete flashcard." },
      { status: 500 }
    );
  }
}
