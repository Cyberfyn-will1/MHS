import { NextRequest, NextResponse } from "next/server";
import { and, desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { quizAttempts, subjects } from "@/db/schema";
import { readExistingProfile } from "@/lib/profile";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  try {
    const profile = await readExistingProfile();
    if (!profile) {
      return NextResponse.json({ attempts: [] });
    }

    const { searchParams } = new URL(request.url);
    const subjectSlug = searchParams.get("subjectSlug");

    let subjectIdFilter: number | null = null;
    if (subjectSlug) {
      const [s] = await db
        .select({ id: subjects.id })
        .from(subjects)
        .where(eq(subjects.slug, subjectSlug))
        .limit(1);
      if (!s) return NextResponse.json({ attempts: [] });
      subjectIdFilter = s.id;
    }

    const rows = await db
      .select({
        id: quizAttempts.id,
        subjectId: quizAttempts.subjectId,
        subjectSlug: subjects.slug,
        subjectName: subjects.name,
        subjectCode: subjects.code,
        department: subjects.department,
        classLevel: quizAttempts.classLevel,
        title: quizAttempts.title,
        difficulty: quizAttempts.difficulty,
        questionFormat: quizAttempts.questionFormat,
        timeLimitSeconds: quizAttempts.timeLimitSeconds,
        status: quizAttempts.status,
        totalScore: quizAttempts.totalScore,
        maxScore: quizAttempts.maxScore,
        competencyLevel: quizAttempts.competencyLevel,
        createdAt: quizAttempts.createdAt,
        completedAt: quizAttempts.completedAt,
      })
      .from(quizAttempts)
      .innerJoin(subjects, eq(subjects.id, quizAttempts.subjectId))
      .where(
        subjectIdFilter
          ? and(
              eq(quizAttempts.profileId, profile.id),
              eq(quizAttempts.subjectId, subjectIdFilter)
            )
          : eq(quizAttempts.profileId, profile.id)
      )
      .orderBy(desc(quizAttempts.createdAt))
      .limit(30);

    return NextResponse.json({ attempts: rows });
  } catch (err) {
    console.error("GET /api/quizzes error:", err);
    return NextResponse.json(
      { error: "Failed to load quiz history." },
      { status: 500 }
    );
  }
}
