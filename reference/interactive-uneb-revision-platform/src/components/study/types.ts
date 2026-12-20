import type {
  ClassLevel,
  Department,
  FormulaRule,
  KeyConceptBlock,
  LevelGroup,
  PaperType,
  ScenarioParameter,
  UnebRubric,
} from "@/db/schema";

export type StudyMode = "summary" | "quiz" | "flashcards";

export interface StudioSubject {
  id: number;
  slug: string;
  name: string;
  code: string;
  levelGroup: LevelGroup;
  paperType: PaperType;
  department: Department;
  iconName: string;
  classes: ClassLevel[];
  description: string;
}

export interface StudioTopic {
  id: number;
  slug: string;
  classLevel: ClassLevel;
  term: number;
  title: string;
  competencyCode: string;
  competencyStatement: string;
  contextLocation: string;
  orderIndex: number;
  quizCount: number;
  flashcardCount: number;
  status: "not_started" | "in_progress" | "mastered";
  bestScore: number;
  hasNote: boolean;
  isBookmarked: boolean;
}

export interface TopicSummaryPayload {
  id: number;
  topicId: number;
  scenarioTitle: string;
  scenarioContext: string;
  scenarioParameters: ScenarioParameter[];
  keyConcepts: KeyConceptBlock[];
  workedTask: string;
  workedSolution: string;
  rubric: UnebRubric;
  pitfalls: string[];
  formulasOrRules: FormulaRule[];
  readTimeMinutes: number;
  imagePath: string | null;
}
