import type {
  Department,
  DifficultyLevel,
  FormulaRule,
  KeyConceptBlock,
  QuestionType,
  ScenarioParameter,
  UnebRubric,
} from "@/db/schema";
import { DEPARTMENT_META, UGANDAN_NAMES } from "@/lib/constants";
import type { SubjectSeedSpec, TopicSeedSpec } from "./types";

function pickName(seed: number): string {
  return UGANDAN_NAMES[Math.abs(seed) % UGANDAN_NAMES.length];
}

function hashStr(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

export function buildSummaryPayload(
  subject: SubjectSeedSpec,
  topic: TopicSeedSpec,
  topicId: number
) {
  const h = hashStr(`${subject.slug}:${topic.classLevel}:${topic.title}`);
  const person = pickName(h);
  const terms = topic.keyTerms;
  const t0 = terms[0] ?? topic.title;
  const t1 = terms[1] ?? "evidence";
  const t2 = terms[2] ?? "application";
  const t3 = terms[3] ?? "sustainability";
  const verb = topic.verb ?? "Explain";

  const scenarioContext = `In ${topic.location}, ${person}—working as ${topic.actor}—encounters a practical challenge linked to ${topic.title.toLowerCase()}. ${topic.situation} Rather than relying on guesswork, the local team requests a structured ${subject.name} (${subject.code}) assessment applying ${t0} and ${t1} so they can make an accurate, safe, and sustainable decision.`;

  const params: ScenarioParameter[] = [
    { label: "Location", value: `${topic.location}, Uganda` },
    { label: "Stakeholder", value: `${person} (${topic.actor})` },
    {
      label: topic.metricLabel ?? "Key Focus",
      value: topic.metricValue ?? `${t0} & ${t1}`,
    },
    { label: "UNEB Paper", value: `${subject.code} · ${topic.classLevel} Term ${topic.term}` },
  ];

  const keyConcepts: KeyConceptBlock[] = [
    {
      heading: `1. Core Principle in Context (${t0})`,
      explanation: `${topic.principle} In ${topic.location}'s scenario, identifying ${t0} directly explains the observed pattern before any intervention or calculation is made.`,
      keyTerms: [t0, t1],
    },
    {
      heading: `2. Analytical Framework & ${topic.ruleLabel}`,
      explanation: `UNEB ${subject.levelGroup} examiners expect candidates to link the real-world evidence to ${topic.ruleLabel}: ${topic.ruleExpr}. Clearly state how ${t1} and ${t2} interact under the conditions faced by ${person}.`,
      keyTerms: [t1, t2],
    },
    {
      heading: `3. Decision, Application & ${t3}`,
      explanation: `${topic.solution} Always close your response by verifying feasibility, safety, or community impact for ${topic.actor} in ${topic.location}.`,
      keyTerms: [t2, t3],
    },
  ];

  const workedTask = `Task (${verb}): Using the scenario in ${topic.location}, (a) identify the underlying ${subject.name.toLowerCase()} cause/relationship involving ${t0}, and (b) recommend and justify a clear step-by-step response that ${person} should adopt based on ${topic.ruleLabel}.`;

  const workedSolution = `(a) Scenario Diagnosis: From the evidence reported by ${person} in ${topic.location}, the situation is governed by ${topic.title.toLowerCase()}. Specifically, ${topic.principle} Applying ${topic.ruleLabel} (${topic.ruleExpr}) establishes the direct link between ${t0} and ${t1}.\n\n(b) Action & Justification: ${topic.solution} By tracking ${t2} alongside ${t3}, ${topic.actor} resolves the immediate issue while preventing recurrence, satisfying both technical accuracy and community practicality expected under UNEB ${subject.code}.`;

  const rubric: UnebRubric = {
    outstanding: `Score 3 (Outstanding): Accurately connects ${topic.location} scenario facts to ${t0}, ${t1}, and ${t2}; applies ${topic.ruleLabel} (${topic.ruleExpr}) precisely; provides a justified, realistic recommendation addressing ${t3} with zero major misconceptions.`,
    moderate: `Score 2 (Moderate): Correctly states the core idea of ${topic.title} and applies ${t0} or ${topic.ruleLabel}, but omits one supporting link to the scenario conditions or provides a brief justification.`,
    basic: `Score 1 (Basic): Gives a generic definition or isolated fact related to ${topic.title} without linking reasoning to ${person}'s situation in ${topic.location}.`,
  };

  const pitfalls: string[] = [
    topic.pitfall,
    `Writing a memorized textbook definition of ${t0} without explicitly referencing the facts and constraints given for ${topic.location}.`,
    `Ignoring the command verb "${verb}"—always match the depth of your explanation or evaluation to the task prompt.`,
  ];

  const formulasOrRules: FormulaRule[] = [
    { label: topic.ruleLabel, expression: topic.ruleExpr },
    {
      label: "Scenario Link Chain",
      expression: `Evidence (${topic.location}) → Principle (${t0}) → Tool (${topic.ruleLabel}) → Outcome (${t3})`,
    },
  ];

  const deptMeta = DEPARTMENT_META[subject.department as Department];

  return {
    topicId,
    scenarioTitle: `${topic.title}: ${topic.location} Case Study`,
    scenarioContext,
    scenarioParametersJson: params,
    keyConceptsJson: keyConcepts,
    workedTask,
    workedSolution,
    rubricJson: rubric,
    pitfallsJson: pitfalls,
    formulasOrRulesJson: formulasOrRules,
    readTimeMinutes: subject.levelGroup === "A-Level" ? 6 : 4,
    imagePath: deptMeta.image,
  };
}

export function buildQuizItemsPayload(
  subject: SubjectSeedSpec,
  topic: TopicSeedSpec,
  topicId: number
) {
  const h = hashStr(`quiz:${subject.slug}:${topic.classLevel}:${topic.title}`);
  const p1 = pickName(h + 1);
  const p2 = pickName(h + 3);
  const p3 = pickName(h + 5);
  const terms = topic.keyTerms;
  const t0 = terms[0] ?? topic.title;
  const t1 = terms[1] ?? "principle";
  const t2 = terms[2] ?? "evidence";
  const t3 = terms[3] ?? "impact";
  const verb = topic.verb ?? "Explain";

  const baseRubric: UnebRubric = {
    outstanding: `Integrates scenario evidence with ${t0}, ${t1}, and ${t2}, correctly applying ${topic.ruleLabel} and justifying the real-world outcome.`,
    moderate: `Applies the core principle of ${topic.title} correctly but leaves out one contextual link or detail regarding ${t2}.`,
    basic: `States an isolated fact about ${t0} with minimal application to the scenario problem.`,
  };

  // Item 1: Basic/Moderate Scenario MCQ (Application decision)
  const correctIdx1 = h % 4;
  const rawOptions1 = [
    `Apply ${t0} using ${topic.ruleLabel} (${topic.ruleExpr}) so ${p1} directly addresses ${t1} based on the scenario evidence.`,
    `Ignore the observed ${t1} conditions in ${topic.location} and repeat the previous routine assuming external factors remain fixed.`,
    `Focus only on memorizing the label "${topic.title}" without adjusting ${t2} or testing the outcome for ${topic.actor}.`,
    `Skip ${t3} checks to save time, risking the error of ${lowercaseFirst(stripPeriod(topic.pitfall))}.`,
  ];
  const options1 = rotateOptions(rawOptions1, correctIdx1);

  // Item 2: Moderate/Outstanding Scenario MCQ (Diagnosing & evaluating pitfall)
  const correctIdx2 = (h + 2) % 4;
  const rawOptions2 = [
    `${topic.solution} This directly avoids the common mistake of ${lowercaseFirst(stripPeriod(topic.pitfall))}.`,
    `Treat ${t0} and ${t1} as completely unrelated factors and base the recommendation solely on unverified opinion.`,
    `Skip recording ${topic.metricLabel ?? "key scenario variables"} and assume the result matches an unrelated textbook example.`,
    `Reverse the relationship in ${topic.ruleLabel} without checking whether the conclusion makes practical sense for ${topic.location}.`,
  ];
  const options2 = rotateOptions(rawOptions2, correctIdx2);

  const items: Array<{
    topicId: number;
    questionType: QuestionType;
    difficulty: DifficultyLevel;
    commandVerb: string;
    scenarioText: string;
    taskPrompt: string;
    hintText: string;
    optionsJson: string[] | null;
    correctOptionIndex: number | null;
    expectedKeywordsJson: string[];
    modelAnswer: string;
    rubricJson: UnebRubric;
    maxScore: number;
    isGenerated: boolean;
  }> = [
    {
      topicId,
      questionType: "scenario_mcq",
      difficulty: "basic",
      commandVerb: "Identify & Apply",
      scenarioText: `At a field visit in ${topic.location}, ${p1} (${topic.actor}) presents the following case: ${topic.situation}`,
      taskPrompt: `Based on UNEB ${subject.name} (${subject.code}) reasoning, which course of action best resolves ${p1}'s challenge using ${topic.title}?`,
      hintText: `Look for the option that links scenario evidence to ${t0} and ${topic.ruleLabel}.`,
      optionsJson: options1,
      correctOptionIndex: correctIdx1,
      expectedKeywordsJson: [t0, t1, topic.ruleLabel],
      modelAnswer: `${rawOptions1[0]} Because ${lowercaseFirst(topic.principle)}`,
      rubricJson: baseRubric,
      maxScore: 3,
      isGenerated: false,
    },
    {
      topicId,
      questionType: "scenario_mcq",
      difficulty: "moderate",
      commandVerb: "Evaluate",
      scenarioText: `During a ${topic.classLevel} revision workshop in ${topic.location}, a team advises ${p2} (${topic.actor}) after observing that ${lowercaseFirst(topic.situation)} Four proposals are tabled for evaluation.`,
      taskPrompt: `Which proposal demonstrates the most accurate, examiner-approved application of ${t0} and ${t2}?`,
      hintText: `Check which choice directly supports ${t2} while avoiding this common pitfall: ${topic.pitfall}`,
      optionsJson: options2,
      correctOptionIndex: correctIdx2,
      expectedKeywordsJson: [t0, t2, t3],
      modelAnswer: `${rawOptions2[0]}`,
      rubricJson: baseRubric,
      maxScore: 3,
      isGenerated: false,
    },
    {
      topicId,
      questionType: "scenario_structured",
      difficulty: "moderate",
      commandVerb: verb,
      scenarioText: `In ${topic.location}, ${p1} works as ${topic.actor}. ${topic.situation}${topic.metricLabel && topic.metricValue ? ` Recorded data — ${topic.metricLabel}: ${topic.metricValue}.` : ""} A community assessment panel asks you to prepare a structured ${subject.name} response.`,
      taskPrompt: `(a) ${verb} the key ${topic.title.toLowerCase()} principle behind what is happening in ${topic.location}.\n(b) Using ${topic.ruleLabel}, advise ${p1} on practical steps to handle the situation effectively.`,
      hintText: `Structure your response in two parts: link the observation to ${t0} and ${t1}, then state ${topic.ruleLabel} (${topic.ruleExpr}) and recommend a concrete action covering ${t2}.`,
      optionsJson: null,
      correctOptionIndex: null,
      expectedKeywordsJson: terms.concat([topic.location.toLowerCase()]),
      modelAnswer: `(a) ${topic.principle} In ${p1}'s case in ${topic.location}, this directly connects ${t0} with ${t1}.\n(b) Applying ${topic.ruleLabel} (${topic.ruleExpr}), ${p1} should proceed as follows: ${topic.solution} Ensuring attention to ${t2} and ${t3} guarantees a reliable, safe outcome.`,
      rubricJson: {
        outstanding: `Score 3 (Outstanding): Clearly explains ${t0} and ${t1} using ${topic.location} scenario facts, applies ${topic.ruleLabel} (${topic.ruleExpr}) accurately, and gives well-justified, actionable advice addressing ${t2} and ${t3}.`,
        moderate: `Score 2 (Moderate): Explains the core principle (${t0}) and gives a relevant step for ${p1}, though either ${topic.ruleLabel} or scenario linkage is incomplete.`,
        basic: `Score 1 (Basic): Mentions ${topic.title} or one keyword without explaining the mechanism or tailoring steps to ${topic.location}.`,
      },
      maxScore: 3,
      isGenerated: false,
    },
    {
      topicId,
      questionType: "scenario_structured",
      difficulty: "outstanding",
      commandVerb: "Justify & Design",
      scenarioText: `Following recent challenges in ${topic.location}, ${p3} (${topic.actor}) must present a comprehensive plan to district stakeholders. ${topic.situation} Previously, a hasty attempt failed because someone overlooked ${t2} and fell into a common mistake (${lowercaseFirst(stripPeriod(topic.pitfall))}).`,
      taskPrompt: `(a) Analyse why the previous hasty attempt was flawed in light of ${topic.title}.\n(b) Design and justify an improved, sustainable response grounded in ${topic.ruleLabel}, clearly explaining how it safeguards ${t3}.`,
      hintText: `Critique the flawed assumption first, then build a step-by-step plan citing ${t0}, ${t1}, ${t2}, and ${t3} alongside ${topic.ruleExpr}.`,
      optionsJson: null,
      correctOptionIndex: null,
      expectedKeywordsJson: terms.concat([topic.ruleLabel.toLowerCase()]),
      modelAnswer: `(a) Critique: The earlier attempt failed due to ${lowercaseFirst(stripPeriod(topic.pitfall))}. Without applying ${t0} and examining ${t1}, the intervention missed the root cause.\n(b) Improved Plan: Grounded in ${topic.ruleLabel} (${topic.ruleExpr}), ${p3} should implement this strategy: ${topic.solution} Monitoring ${t2} continuously protects ${t3} and delivers lasting results in ${topic.location}.`,
      rubricJson: {
        outstanding: `Score 3 (Outstanding): Gives an insightful diagnosis of the flawed attempt, designs a complete and realistic plan using ${topic.ruleLabel}, integrates ${t0}, ${t1}, and ${t2}, and thoroughly justifies long-term ${t3}.`,
        moderate: `Score 2 (Moderate): Identifies why the first attempt failed and proposes a sound alternative using ${t0}, but lacks full justification or omits ${t3} sustainability.`,
        basic: `Score 1 (Basic): Provides a brief opinion or partial fix without analyzing the flaw or applying ${topic.ruleLabel}.`,
      },
      maxScore: 3,
      isGenerated: false,
    },
  ];

  return items;
}

export function buildFlashcardsPayload(
  subject: SubjectSeedSpec,
  topic: TopicSeedSpec,
  topicId: number
) {
  const h = hashStr(`card:${subject.slug}:${topic.classLevel}:${topic.title}`);
  const p1 = pickName(h + 2);
  const p2 = pickName(h + 6);
  const terms = topic.keyTerms;
  const t0 = terms[0] ?? topic.title;
  const t1 = terms[1] ?? "evidence";
  const t2 = terms[2] ?? "method";
  const t3 = terms[3] ?? "outcome";

  return [
    {
      topicId,
      scenarioPrompt: `In ${topic.location}, ${p1} (${topic.actor}) faces this situation: ${topic.situation}`,
      taskQuestion: `What ${subject.name} principle explains this case and how should ${p1} diagnose it?`,
      hint: `Connect the observation to ${t0} and ${t1}.`,
      answerText: `${topic.principle} Start by checking ${t0} and measuring/reviewing ${t1} under the exact conditions reported in ${topic.location}.`,
      principle: `${topic.ruleLabel}: ${topic.ruleExpr}`,
      examinerTip: `UNEB Score 3 cue: Quote the scenario condition before stating the principle of ${t0}.`,
      difficulty: "basic" as DifficultyLevel,
      createdByProfileId: null,
    },
    {
      topicId,
      scenarioPrompt: `${p2} must advise ${topic.actor} in ${topic.location} on solving a ${topic.title.toLowerCase()} challenge using ${topic.ruleLabel}.`,
      taskQuestion: `State the practical solution you would recommend and justify why it works.`,
      hint: `Apply "${topic.ruleExpr}" and focus on ${t2} and ${t3}.`,
      answerText: `${topic.solution}`,
      principle: `Key terms: ${terms.join(" · ")}`,
      examinerTip: `Show cause → action → expected effect on ${t3} rather than writing bulleted one-word answers.`,
      difficulty: "moderate" as DifficultyLevel,
      createdByProfileId: null,
    },
    {
      topicId,
      scenarioPrompt: `A ${topic.classLevel} candidate answers a UNEB ${subject.code} scenario on ${topic.title} (${topic.location} context) but drops from Score 3 (Outstanding) to Score 1 (Basic).`,
      taskQuestion: `What critical mistake must you avoid, and how do you upgrade the answer to Score 3?`,
      hint: `Think about common errors with ${t0} and scenario linkage.`,
      answerText: `Pitfall to avoid: ${topic.pitfall} Upgrade to Score 3 by explicitly linking ${t0}, ${t1}, and ${t2} via ${topic.ruleLabel} (${topic.ruleExpr}) back to the stakeholder's problem.`,
      principle: `UNEB Competency Scale: 1 Basic → 2 Moderate → 3 Outstanding`,
      examinerTip: `Always underline the command verb (${topic.verb ?? "Explain"}) and scenario figures before drafting your response.`,
      difficulty: "outstanding" as DifficultyLevel,
      createdByProfileId: null,
    },
  ];
}

function rotateOptions(options: string[], targetIndexForFirst: number): string[] {
  const result = new Array<string>(options.length);
  result[targetIndexForFirst] = options[0];
  let cursor = 1;
  for (let i = 0; i < options.length; i++) {
    if (i === targetIndexForFirst) continue;
    result[i] = options[cursor++];
  }
  return result;
}

function lowercaseFirst(s: string): string {
  if (!s) return s;
  return s.charAt(0).toLowerCase() + s.slice(1);
}

function stripPeriod(s: string): string {
  return s.trim().replace(/[.]+$/, "");
}
