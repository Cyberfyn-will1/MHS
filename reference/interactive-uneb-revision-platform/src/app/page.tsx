import { asc, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { subjects, topicProgress, topics } from "@/db/schema";
import { readExistingProfile } from "@/lib/profile";
import { HubClient, type HubSubjectItem } from "@/components/HubClient";

export const dynamic = "force-dynamic";

export default async function HomePage() {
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

  const countMap = new Map<number, Record<string, number>>();
  const totalMap = new Map<number, number>();
  let totalCatalogTopics = 0;

  for (const row of topicCounts) {
    const rec = countMap.get(row.subjectId) ?? {};
    rec[row.classLevel] = row.count;
    countMap.set(row.subjectId, rec);
    totalMap.set(row.subjectId, (totalMap.get(row.subjectId) ?? 0) + row.count);
    totalCatalogTopics += row.count;
  }

  const masteredClassMap = new Map<number, Record<string, number>>();
  const masteredTotalMap = new Map<number, number>();

  if (profile) {
    const masteredRows = await db
      .select({
        subjectId: topics.subjectId,
        classLevel: topics.classLevel,
        status: topicProgress.status,
      })
      .from(topicProgress)
      .innerJoin(topics, eq(topicProgress.topicId, topics.id))
      .where(eq(topicProgress.profileId, profile.id));
    for (const r of masteredRows) {
      if (r.status !== "mastered") continue;
      const rec = masteredClassMap.get(r.subjectId) ?? {};
      rec[r.classLevel] = (rec[r.classLevel] ?? 0) + 1;
      masteredClassMap.set(r.subjectId, rec);
      masteredTotalMap.set(
        r.subjectId,
        (masteredTotalMap.get(r.subjectId) ?? 0) + 1
      );
    }
  }

  const initialSubjects: HubSubjectItem[] = allSubjects.map((s) => ({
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
    totalTopics: totalMap.get(s.id) ?? 0,
    topicsByClass: countMap.get(s.id) ?? {},
    masteredTotal: masteredTotalMap.get(s.id) ?? 0,
    masteredByClass: masteredClassMap.get(s.id) ?? {},
  }));

  return (
    <HubClient
      initialSubjects={initialSubjects}
      totalCatalogTopics={totalCatalogTopics}
    />
  );
}
