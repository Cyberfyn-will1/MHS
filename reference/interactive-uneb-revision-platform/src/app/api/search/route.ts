import { NextRequest, NextResponse } from "next/server";
import { asc, eq, ilike, or } from "drizzle-orm";
import { db } from "@/db";
import { subjects, summaries, topics } from "@/db/schema";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const q = (searchParams.get("q") ?? "").trim();

    if (!q) {
      const topSubjects = await db
        .select({
          id: subjects.id,
          slug: subjects.slug,
          name: subjects.name,
          code: subjects.code,
          levelGroup: subjects.levelGroup,
          department: subjects.department,
          iconName: subjects.iconName,
        })
        .from(subjects)
        .orderBy(asc(subjects.sortOrder))
        .limit(10);
      return NextResponse.json({ subjects: topSubjects, topics: [] });
    }

    const pattern = `%${q}%`;
    const [matchedSubjects, matchedTopics] = await Promise.all([
      db
        .select({
          id: subjects.id,
          slug: subjects.slug,
          name: subjects.name,
          code: subjects.code,
          levelGroup: subjects.levelGroup,
          department: subjects.department,
          iconName: subjects.iconName,
        })
        .from(subjects)
        .where(
          or(
            ilike(subjects.name, pattern),
            ilike(subjects.code, pattern),
            ilike(subjects.department, pattern)
          )
        )
        .orderBy(asc(subjects.sortOrder))
        .limit(10),
      db
        .select({
          id: topics.id,
          slug: topics.slug,
          title: topics.title,
          classLevel: topics.classLevel,
          contextLocation: topics.contextLocation,
          subjectSlug: subjects.slug,
          subjectName: subjects.name,
          subjectCode: subjects.code,
          department: subjects.department,
          scenarioTitle: summaries.scenarioTitle,
        })
        .from(topics)
        .innerJoin(subjects, eq(subjects.id, topics.subjectId))
        .leftJoin(summaries, eq(summaries.topicId, topics.id))
        .where(
          or(
            ilike(topics.title, pattern),
            ilike(topics.contextLocation, pattern),
            ilike(topics.competencyStatement, pattern),
            ilike(summaries.scenarioTitle, pattern),
            ilike(summaries.scenarioContext, pattern)
          )
        )
        .orderBy(asc(topics.classLevel), asc(topics.title))
        .limit(18),
    ]);

    return NextResponse.json({
      subjects: matchedSubjects,
      topics: matchedTopics,
    });
  } catch (err) {
    console.error("GET /api/search error:", err);
    return NextResponse.json({ error: "Search failed." }, { status: 500 });
  }
}
