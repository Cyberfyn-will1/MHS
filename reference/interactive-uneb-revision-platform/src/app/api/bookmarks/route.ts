import { NextRequest, NextResponse } from "next/server";
import { and, desc, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { bookmarks, flashcards, subjects, topics } from "@/db/schema";
import {
  buildProfileCookieOptions,
  getOrCreateProfile,
  readExistingProfile,
} from "@/lib/profile";

export const dynamic = "force-dynamic";

const toggleSchema = z.object({
  itemType: z.enum(["topic", "flashcard"]),
  itemId: z.number().int().positive(),
});

export async function GET() {
  try {
    const profile = await readExistingProfile();
    if (!profile) {
      return NextResponse.json({ savedTopics: [], savedFlashcards: [] });
    }

    const rows = await db
      .select()
      .from(bookmarks)
      .where(eq(bookmarks.profileId, profile.id))
      .orderBy(desc(bookmarks.createdAt));

    const topicIds = rows
      .filter((r) => r.itemType === "topic")
      .map((r) => r.itemId);
    const cardIds = rows
      .filter((r) => r.itemType === "flashcard")
      .map((r) => r.itemId);

    const savedTopics =
      topicIds.length > 0
        ? await db
            .select({
              id: topics.id,
              slug: topics.slug,
              title: topics.title,
              classLevel: topics.classLevel,
              subjectSlug: subjects.slug,
              subjectName: subjects.name,
              subjectCode: subjects.code,
              department: subjects.department,
            })
            .from(topics)
            .innerJoin(subjects, eq(subjects.id, topics.subjectId))
            .where(inArray(topics.id, topicIds))
        : [];

    const savedFlashcards =
      cardIds.length > 0
        ? await db
            .select({
              id: flashcards.id,
              topicId: flashcards.topicId,
              taskQuestion: flashcards.taskQuestion,
              scenarioPrompt: flashcards.scenarioPrompt,
              topicTitle: topics.title,
              topicSlug: topics.slug,
              classLevel: topics.classLevel,
              subjectSlug: subjects.slug,
              subjectName: subjects.name,
              department: subjects.department,
            })
            .from(flashcards)
            .innerJoin(topics, eq(topics.id, flashcards.topicId))
            .innerJoin(subjects, eq(subjects.id, topics.subjectId))
            .where(inArray(flashcards.id, cardIds))
        : [];

    return NextResponse.json({ savedTopics, savedFlashcards });
  } catch (err) {
    console.error("GET /api/bookmarks error:", err);
    return NextResponse.json(
      { error: "Failed to load bookmarks." },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const parsed = toggleSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid bookmark payload." },
        { status: 400 }
      );
    }

    const { profile, isNewCookie } = await getOrCreateProfile();
    const [existing] = await db
      .select()
      .from(bookmarks)
      .where(
        and(
          eq(bookmarks.profileId, profile.id),
          eq(bookmarks.itemType, parsed.data.itemType),
          eq(bookmarks.itemId, parsed.data.itemId)
        )
      )
      .limit(1);

    let isBookmarked: boolean;
    if (existing) {
      await db.delete(bookmarks).where(eq(bookmarks.id, existing.id));
      isBookmarked = false;
    } else {
      await db.insert(bookmarks).values({
        profileId: profile.id,
        itemType: parsed.data.itemType,
        itemId: parsed.data.itemId,
      });
      isBookmarked = true;
    }

    const res = NextResponse.json({ isBookmarked });
    if (isNewCookie) {
      res.cookies.set(buildProfileCookieOptions(profile.id));
    }
    return res;
  } catch (err) {
    console.error("POST /api/bookmarks error:", err);
    return NextResponse.json(
      { error: "Failed to toggle bookmark." },
      { status: 500 }
    );
  }
}
