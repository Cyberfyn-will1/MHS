import { NextRequest, NextResponse } from "next/server";
import { asc, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  subjects,
  topics,
  topicProgress,
  type ClassLevel,
  type Department,
} from "@/db/schema";
import { readExistingProfile } from "@/lib/profile";

export const dynamic = "force-dynamic";

const VALID_CLASSES = new Set<ClassLevel>(["S1", "S2", "S3", "S4", "S5", "S6"]);
const VALID_DEPTS = new Set<Department>([
  "sciences",
  "humanities",
  "languages",
  "vocational",
]);

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const rawClass = searchParams.get("class")?.toUpperCase() ?? "";
    const rawDept = searchParams.get("department")?.toLowerCase() ?? "";
    const query = (searchParams.get("q") ?? "").trim().toLowerCase();
    const pinnedOnly = searchParams.get("pinnedOnly") === "true";

    const filterClass = VALID_CLASSES.has(rawClass as ClassLevel)
      ? (rawClass as ClassLevel)
      : null;
    const filterDept = VALID_DEPTS.has(rawDept as Department)
      ? (rawDept as Department)
      : null;

    const [allSubjects, topicCounts, profile] = await Promise.all([
      db.select().from(subjects).orderBy(asc(subjects.sortOrder), asc(subjects.name)),
      db
        .select({
          subjectId: topics.subjectId,
          classLevel: topics.classLevel,
          count: sql<number>`count(*)::int`,
        })
        .from(topics)
        .groupBy(topics.subjectId, topics.classLevel),
      readExistingProfile(),
    ]);

    const masteredBySubject = new Map<number, number>();
    const masteredBySubjectClass = new Map<string, number>();
    const startedBySubject = new Map<number, number>();

    if (profile) {
      const progressRows = await db
        .select({
          subjectId: topics.subjectId,
          classLevel: topics.classLevel,
          status: topicProgress.status,
        })
        .from(topicProgress)
        .innerJoin(topics, eq(topicProgress.topicId, topics.id))
        .where(eq(topicProgress.profileId, profile.id));

      for (const row of progressRows) {
        startedBySubject.set(
          row.subjectId,
          (startedBySubject.get(row.subjectId) ?? 0) + 1
        );
        if (row.status === "mastered") {
          masteredBySubject.set(
            row.subjectId,
            (masteredBySubject.get(row.subjectId) ?? 0) + 1
          );
          const k = `${row.subjectId}:${row.classLevel}`;
          masteredBySubjectClass.set(k, (masteredBySubjectClass.get(k) ?? 0) + 1);
        }
      }
    }

    const totalBySubject = new Map<number, number>();
    const countBySubjectClass = new Map<string, number>();
    for (const tc of topicCounts) {
      totalBySubject.set(
        tc.subjectId,
        (totalBySubject.get(tc.subjectId) ?? 0) + tc.count
      );
      countBySubjectClass.set(`${tc.subjectId}:${tc.classLevel}`, tc.count);
    }

    const pinnedSet = new Set(profile?.pinnedSubjectSlugsJson ?? []);

    const enriched = allSubjects
      .map((s) => {
        const totalTopics = totalBySubject.get(s.id) ?? 0;
        const classTopics = filterClass
          ? countBySubjectClass.get(`${s.id}:${filterClass}`) ?? 0
          : totalTopics;
        const masteredTotal = masteredBySubject.get(s.id) ?? 0;
        const masteredInClass = filterClass
          ? masteredBySubjectClass.get(`${s.id}:${filterClass}`) ?? 0
          : masteredTotal;

        return {
          id: s.id,
          slug: s.slug,
          name: s.name,
          code: s.code,
          levelGroup: s.levelGroup,
          paperType: s.paperType,
          department: s.department,
          iconName: s.iconName,
          classes: s.classesJson,
          description: s.description,
          totalTopics,
          classTopics,
          masteredTotal,
          masteredInClass,
          startedTotal: startedBySubject.get(s.id) ?? 0,
          isPinned: pinnedSet.has(s.slug),
        };
      })
      .filter((s) => {
        if (filterClass && !s.classes.includes(filterClass)) return false;
        if (filterDept && s.department !== filterDept) return false;
        if (pinnedOnly && !s.isPinned) return false;
        if (query) {
          const hay = `${s.name} ${s.code} ${s.department} ${s.description}`.toLowerCase();
          if (!hay.includes(query)) return false;
        }
        return true;
      });

    return NextResponse.json({
      subjects: enriched,
      meta: {
        totalCatalogSubjects: allSubjects.length,
        totalCatalogTopics: Array.from(totalBySubject.values()).reduce(
          (a, b) => a + b,
          0
        ),
        activeClass: filterClass,
        activeDepartment: filterDept,
      },
    });
  } catch (err) {
    console.error("GET /api/subjects error:", err);
    return NextResponse.json(
      { error: "Failed to load subjects." },
      { status: 500 }
    );
  }
}
