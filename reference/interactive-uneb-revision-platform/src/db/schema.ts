import {
  pgTable,
  serial,
  text,
  integer,
  boolean,
  real,
  timestamp,
  jsonb,
  uniqueIndex,
  index,
} from "drizzle-orm/pg-core";

export type Department = "sciences" | "humanities" | "languages" | "vocational";
export type ClassLevel = "S1" | "S2" | "S3" | "S4" | "S5" | "S6";
export type LevelGroup = "O-Level" | "A-Level";
export type PaperType = "Compulsory" | "Elective" | "Principal" | "Subsidiary";
export type DifficultyLevel = "basic" | "moderate" | "outstanding";
export type QuestionType = "scenario_mcq" | "scenario_structured";

export interface ScenarioParameter {
  label: string;
  value: string;
}

export interface KeyConceptBlock {
  heading: string;
  explanation: string;
  keyTerms: string[];
}

export interface UnebRubric {
  outstanding: string;
  moderate: string;
  basic: string;
}

export interface FormulaRule {
  label: string;
  expression: string;
}

export interface QuizAttemptItemSnapshot {
  itemKey: string;
  sourceQuizItemId: number;
  topicId: number;
  topicTitle: string;
  classLevel: string;
  questionType: QuestionType;
  difficulty: DifficultyLevel;
  commandVerb: string;
  scenarioText: string;
  taskPrompt: string;
  hintText: string;
  options: string[] | null;
  correctOptionIndex: number | null;
  expectedKeywords: string[];
  modelAnswer: string;
  rubric: UnebRubric;
  maxScore: number;
  isVariant: boolean;
}

export interface QuizAnswerEntry {
  selectedOption?: number;
  textResponse?: string;
  flagged?: boolean;
  usedHint?: boolean;
  awardedScore?: number;
  selfScore?: number;
  matchedKeywords?: string[];
  feedback?: string;
}

export const subjects = pgTable(
  "subjects",
  {
    id: serial("id").primaryKey(),
    slug: text("slug").notNull().unique(),
    name: text("name").notNull(),
    code: text("code").notNull(),
    levelGroup: text("level_group").$type<LevelGroup>().notNull(),
    paperType: text("paper_type").$type<PaperType>().notNull(),
    department: text("department").$type<Department>().notNull(),
    iconName: text("icon_name").notNull(),
    classesJson: jsonb("classes_json").$type<ClassLevel[]>().notNull(),
    description: text("description").notNull(),
    sortOrder: integer("sort_order").default(0).notNull(),
  },
  (table) => [
    index("subjects_level_idx").on(table.levelGroup),
    index("subjects_dept_idx").on(table.department),
  ]
);

export const topics = pgTable(
  "topics",
  {
    id: serial("id").primaryKey(),
    subjectId: integer("subject_id")
      .references(() => subjects.id, { onDelete: "cascade" })
      .notNull(),
    slug: text("slug").notNull(),
    classLevel: text("class_level").$type<ClassLevel>().notNull(),
    term: integer("term").default(1).notNull(),
    title: text("title").notNull(),
    competencyCode: text("competency_code").notNull(),
    competencyStatement: text("competency_statement").notNull(),
    contextLocation: text("context_location").notNull(),
    orderIndex: integer("order_index").default(0).notNull(),
  },
  (table) => [
    uniqueIndex("topics_subject_class_slug_uidx").on(
      table.subjectId,
      table.classLevel,
      table.slug
    ),
    index("topics_subject_class_idx").on(table.subjectId, table.classLevel),
  ]
);

export const summaries = pgTable("summaries", {
  id: serial("id").primaryKey(),
  topicId: integer("topic_id")
    .references(() => topics.id, { onDelete: "cascade" })
    .notNull()
    .unique(),
  scenarioTitle: text("scenario_title").notNull(),
  scenarioContext: text("scenario_context").notNull(),
  scenarioParametersJson: jsonb("scenario_parameters_json")
    .$type<ScenarioParameter[]>()
    .notNull(),
  keyConceptsJson: jsonb("key_concepts_json")
    .$type<KeyConceptBlock[]>()
    .notNull(),
  workedTask: text("worked_task").notNull(),
  workedSolution: text("worked_solution").notNull(),
  rubricJson: jsonb("rubric_json").$type<UnebRubric>().notNull(),
  pitfallsJson: jsonb("pitfalls_json").$type<string[]>().notNull(),
  formulasOrRulesJson: jsonb("formulas_or_rules_json")
    .$type<FormulaRule[]>()
    .notNull(),
  readTimeMinutes: integer("read_time_minutes").default(5).notNull(),
  imagePath: text("image_path"),
});

export const quizItems = pgTable(
  "quiz_items",
  {
    id: serial("id").primaryKey(),
    topicId: integer("topic_id")
      .references(() => topics.id, { onDelete: "cascade" })
      .notNull(),
    questionType: text("question_type").$type<QuestionType>().notNull(),
    difficulty: text("difficulty").$type<DifficultyLevel>().notNull(),
    commandVerb: text("command_verb").notNull(),
    scenarioText: text("scenario_text").notNull(),
    taskPrompt: text("task_prompt").notNull(),
    hintText: text("hint_text").notNull(),
    optionsJson: jsonb("options_json").$type<string[] | null>(),
    correctOptionIndex: integer("correct_option_index"),
    expectedKeywordsJson: jsonb("expected_keywords_json")
      .$type<string[]>()
      .notNull(),
    modelAnswer: text("model_answer").notNull(),
    rubricJson: jsonb("rubric_json").$type<UnebRubric>().notNull(),
    maxScore: integer("max_score").default(3).notNull(),
    isGenerated: boolean("is_generated").default(false).notNull(),
  },
  (table) => [
    index("quiz_items_topic_idx").on(table.topicId),
    index("quiz_items_type_diff_idx").on(table.questionType, table.difficulty),
  ]
);

export const flashcards = pgTable(
  "flashcards",
  {
    id: serial("id").primaryKey(),
    topicId: integer("topic_id")
      .references(() => topics.id, { onDelete: "cascade" })
      .notNull(),
    scenarioPrompt: text("scenario_prompt").notNull(),
    taskQuestion: text("task_question").notNull(),
    hint: text("hint").notNull(),
    answerText: text("answer_text").notNull(),
    principle: text("principle").notNull(),
    examinerTip: text("examiner_tip").notNull(),
    difficulty: text("difficulty")
      .$type<DifficultyLevel>()
      .default("moderate")
      .notNull(),
    createdByProfileId: text("created_by_profile_id"),
  },
  (table) => [index("flashcards_topic_idx").on(table.topicId)]
);

export const userProfiles = pgTable("user_profiles", {
  id: text("id").primaryKey(),
  displayName: text("display_name").default("Scholar").notNull(),
  email: text("email").unique(),
  passwordHash: text("password_hash"),
  preferredClass: text("preferred_class").$type<ClassLevel>().default("S3").notNull(),
  pinnedSubjectSlugsJson: jsonb("pinned_subject_slugs_json")
    .$type<string[]>()
    .default([])
    .notNull(),
  theme: text("theme").$type<"light" | "dark">().default("light").notNull(),
  fontSize: text("font_size").$type<"sm" | "base" | "lg">().default("base").notNull(),
  density: text("density")
    .$type<"comfortable" | "compact">()
    .default("comfortable")
    .notNull(),
  showHints: boolean("show_hints").default(true).notNull(),
  highlightTerms: boolean("highlight_terms").default(true).notNull(),
  autoExpandRubric: boolean("auto_expand_rubric").default(true).notNull(),
  onboardingDone: boolean("onboarding_done").default(false).notNull(),
  lastSubjectSlug: text("last_subject_slug"),
  lastTopicId: integer("last_topic_id"),
  lastMode: text("last_mode")
    .$type<"summary" | "quiz" | "flashcards">()
    .default("summary")
    .notNull(),
  streakDays: integer("streak_days").default(1).notNull(),
  lastActiveDate: text("last_active_date"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const topicProgress = pgTable(
  "topic_progress",
  {
    id: serial("id").primaryKey(),
    profileId: text("profile_id")
      .references(() => userProfiles.id, { onDelete: "cascade" })
      .notNull(),
    topicId: integer("topic_id")
      .references(() => topics.id, { onDelete: "cascade" })
      .notNull(),
    status: text("status")
      .$type<"in_progress" | "mastered">()
      .default("in_progress")
      .notNull(),
    bestScore: integer("best_score").default(0).notNull(),
    personalNote: text("personal_note").default("").notNull(),
    lastStudiedAt: timestamp("last_studied_at").defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex("topic_progress_profile_topic_uidx").on(
      table.profileId,
      table.topicId
    ),
  ]
);

export const bookmarks = pgTable(
  "bookmarks",
  {
    id: serial("id").primaryKey(),
    profileId: text("profile_id")
      .references(() => userProfiles.id, { onDelete: "cascade" })
      .notNull(),
    itemType: text("item_type")
      .$type<"topic" | "flashcard" | "quiz_item">()
      .notNull(),
    itemId: integer("item_id").notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex("bookmarks_profile_item_uidx").on(
      table.profileId,
      table.itemType,
      table.itemId
    ),
  ]
);

export const flashcardProgress = pgTable(
  "flashcard_progress",
  {
    id: serial("id").primaryKey(),
    profileId: text("profile_id")
      .references(() => userProfiles.id, { onDelete: "cascade" })
      .notNull(),
    flashcardId: integer("flashcard_id")
      .references(() => flashcards.id, { onDelete: "cascade" })
      .notNull(),
    easeFactor: real("ease_factor").default(2.5).notNull(),
    intervalDays: integer("interval_days").default(0).notNull(),
    repetitions: integer("repetitions").default(0).notNull(),
    lastRating: text("last_rating").$type<"again" | "hard" | "good" | "easy">(),
    nextReviewAt: timestamp("next_review_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex("flashcard_progress_profile_card_uidx").on(
      table.profileId,
      table.flashcardId
    ),
  ]
);

export const quizAttempts = pgTable(
  "quiz_attempts",
  {
    id: serial("id").primaryKey(),
    profileId: text("profile_id")
      .references(() => userProfiles.id, { onDelete: "cascade" })
      .notNull(),
    subjectId: integer("subject_id")
      .references(() => subjects.id, { onDelete: "cascade" })
      .notNull(),
    classLevel: text("class_level").notNull(),
    title: text("title").notNull(),
    difficulty: text("difficulty").notNull(),
    questionFormat: text("question_format").notNull(),
    timeLimitSeconds: integer("time_limit_seconds"),
    status: text("status")
      .$type<"in_progress" | "completed">()
      .default("in_progress")
      .notNull(),
    itemsSnapshotJson: jsonb("items_snapshot_json")
      .$type<QuizAttemptItemSnapshot[]>()
      .notNull(),
    answersJson: jsonb("answers_json")
      .$type<Record<string, QuizAnswerEntry>>()
      .default({})
      .notNull(),
    totalScore: integer("total_score").default(0).notNull(),
    maxScore: integer("max_score").default(0).notNull(),
    competencyLevel: text("competency_level").$type<
      "Outstanding" | "Moderate" | "Basic" | null
    >(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    completedAt: timestamp("completed_at"),
  },
  (table) => [
    index("quiz_attempts_profile_idx").on(table.profileId),
    index("quiz_attempts_subject_idx").on(table.subjectId),
  ]
);
