import type {
  ClassLevel,
  Department,
  LevelGroup,
  PaperType,
} from "@/db/schema";

export interface TopicSeedSpec {
  classLevel: ClassLevel;
  term: 1 | 2 | 3;
  title: string;
  /** Real Ugandan town/region for authentic scenario grounding */
  location: string;
  /** Concise stakeholder/actor e.g. "a dairy cooperative manager" */
  actor: string;
  /** Realistic situation/problem vignette (1-2 crisp sentences) */
  situation: string;
  /** Core principle, law, or analytical mechanism */
  principle: string;
  /** Key formula, rule, or structured framework */
  ruleLabel: string;
  ruleExpr: string;
  /** 4-5 key syllabus terms for examiner highlighting and rubric grading */
  keyTerms: string[];
  /** Practical application/solution step */
  solution: string;
  /** Common mistake students make in UNEB scenario exams */
  pitfall: string;
  /** Optional numerical/factual data pair */
  metricLabel?: string;
  metricValue?: string;
  /** Primary UNEB command verb */
  verb?: string;
}

/**
 * Compact tuple for efficient, rich topic definitions across all 49 UNEB subjects:
 * [classLevel, term, title, location, actor, situation, principle, ruleLabel, ruleExpr, keyTerms, solution, pitfall, metricPair?, verb?]
 */
export type CompactTopic = [
  ClassLevel,
  1 | 2 | 3,
  string,
  string,
  string,
  string,
  string,
  string,
  string,
  string[],
  string,
  string,
  string?,
  string?
];

export interface SubjectSeedSpec {
  slug: string;
  name: string;
  code: string;
  levelGroup: LevelGroup;
  paperType: PaperType;
  department: Department;
  iconName: string;
  classes: ClassLevel[];
  description: string;
  topics: CompactTopic[];
}

export function unpackTopic(tuple: CompactTopic): TopicSeedSpec {
  const [
    classLevel,
    term,
    title,
    location,
    actor,
    situation,
    principle,
    ruleLabel,
    ruleExpr,
    keyTerms,
    solution,
    pitfall,
    metricPair,
    verb,
  ] = tuple;

  let metricLabel: string | undefined;
  let metricValue: string | undefined;
  if (metricPair && metricPair.includes(":")) {
    const idx = metricPair.indexOf(":");
    metricLabel = metricPair.slice(0, idx).trim();
    metricValue = metricPair.slice(idx + 1).trim();
  }

  return {
    classLevel,
    term,
    title,
    location,
    actor,
    situation,
    principle,
    ruleLabel,
    ruleExpr,
    keyTerms,
    solution,
    pitfall,
    metricLabel,
    metricValue,
    verb: verb ?? "Explain",
  };
}
