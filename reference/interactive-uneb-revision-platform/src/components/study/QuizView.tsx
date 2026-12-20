"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Award,
  Calculator,
  Check,
  CheckCircle2,
  Clock,
  Flag,
  History,
  Layers,
  Lightbulb,
  Maximize2,
  RotateCcw,
  Send,
  Shuffle,
  Sparkles,
  Target,
  Timer,
  Trash2,
  Volume2,
  X,
} from "lucide-react";
import type {
  ClassLevel,
  QuizAnswerEntry,
  QuizAttemptItemSnapshot,
} from "@/db/schema";
import { useApp } from "@/components/AppProvider";
import { IconButton } from "@/components/SubjectIcon";
import { DEPARTMENT_META } from "@/lib/constants";
import { cn, formatDuration } from "@/lib/utils";
import type { StudioSubject, StudioTopic, StudyMode } from "./types";

interface QuizAttemptRecord {
  id: number;
  subjectId: number;
  classLevel: string;
  title: string;
  difficulty: string;
  questionFormat: string;
  timeLimitSeconds: number | null;
  status: "in_progress" | "completed";
  itemsSnapshotJson: QuizAttemptItemSnapshot[];
  answersJson: Record<string, QuizAnswerEntry>;
  totalScore: number;
  maxScore: number;
  competencyLevel: "Outstanding" | "Moderate" | "Basic" | null;
  createdAt: string;
  completedAt: string | null;
}

interface HistoryRow {
  id: number;
  title: string;
  classLevel: string;
  difficulty: string;
  questionFormat: string;
  status: "in_progress" | "completed";
  totalScore: number;
  maxScore: number;
  competencyLevel: string | null;
  createdAt: string;
}

interface QuizViewProps {
  subject: StudioSubject;
  topics: StudioTopic[];
  activeTopic: StudioTopic;
  activeClass: ClassLevel;
  initialAttemptId?: number | null;
  onSwitchMode: (mode: StudyMode) => void;
  onRefreshTopics: () => Promise<void>;
}

export function QuizView({
  subject,
  topics,
  activeTopic,
  activeClass,
  initialAttemptId,
  onSwitchMode,
  onRefreshTopics,
}: QuizViewProps) {
  const { profile, focusMode, setFocusMode, refreshPreferences, showToast } =
    useApp();
  const dm = DEPARTMENT_META[subject.department];

  // Generator Configuration State
  const [classScope, setClassScope] = useState<ClassLevel | "ALL">(activeClass);
  const [selectedTopicIds, setSelectedTopicIds] = useState<number[]>([
    activeTopic.id,
  ]);
  const [difficulty, setDifficulty] = useState<
    "basic" | "moderate" | "outstanding" | "mixed"
  >("mixed");
  const [questionFormat, setQuestionFormat] = useState<
    "scenario_mcq" | "scenario_structured" | "mixed"
  >("mixed");
  const [questionCount, setQuestionCount] = useState<number>(4);
  const [timed, setTimed] = useState<boolean>(true);
  const [weakTopicsOnly, setWeakTopicsOnly] = useState<boolean>(false);
  const [generateVariants, setGenerateVariants] = useState<boolean>(false);
  const [generating, setGenerating] = useState<boolean>(false);

  // Active Attempt & History State
  const [attempt, setAttempt] = useState<QuizAttemptRecord | null>(null);
  const [answers, setAnswers] = useState<Record<string, QuizAnswerEntry>>({});
  const [currentIdx, setCurrentIdx] = useState(0);
  const [revealedHints, setRevealedHints] = useState<Set<string>>(new Set());
  const [secondsLeft, setSecondsLeft] = useState<number | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [history, setHistory] = useState<HistoryRow[]>([]);
  const [showCalc, setShowCalc] = useState(false);
  const [calcExpr, setCalcExpr] = useState("");
  const [calcOut, setCalcOut] = useState<string>("");

  const [prevTopicId, setPrevTopicId] = useState(activeTopic.id);
  if (prevTopicId !== activeTopic.id) {
    setPrevTopicId(activeTopic.id);
    if (!attempt) {
      setClassScope(activeTopic.classLevel);
      setSelectedTopicIds([activeTopic.id]);
    }
  }

  const loadHistory = useCallback(async () => {
    try {
      const res = await fetch(
        `/api/quizzes?subjectSlug=${encodeURIComponent(subject.slug)}`,
        { cache: "no-store" }
      );
      if (res.ok) {
        const data = await res.json();
        setHistory(data.attempts ?? []);
      }
    } catch {
      // ignore
    }
  }, [subject.slug]);

  useEffect(() => {
    let active = true;
    fetch(`/api/quizzes?subjectSlug=${encodeURIComponent(subject.slug)}`, {
      cache: "no-store",
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (active && data) setHistory(data.attempts ?? []);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [subject.slug]);

  // Open deep-linked attempt from query param (?attempt=12)
  useEffect(() => {
    if (!initialAttemptId) return;
    (async () => {
      const res = await fetch(`/api/quizzes/${initialAttemptId}`, {
        cache: "no-store",
      });
      if (res.ok) {
        const data = await res.json();
        if (data.attempt) {
          setAttempt(data.attempt);
          setAnswers(data.attempt.answersJson ?? {});
          setCurrentIdx(0);
          setSecondsLeft(
            data.attempt.status === "in_progress"
              ? data.attempt.timeLimitSeconds
              : null
          );
        }
      }
    })();
  }, [initialAttemptId]);

  const eligibleTopics = useMemo(
    () =>
      classScope === "ALL"
        ? topics
        : topics.filter((t) => t.classLevel === classScope),
    [classScope, topics]
  );

  const toggleTopicId = (id: number) => {
    setSelectedTopicIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handleGenerate = async () => {
    setGenerating(true);
    try {
      const validIds = selectedTopicIds.filter((id) =>
        eligibleTopics.some((t) => t.id === id)
      );
      const res = await fetch("/api/quizzes/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          subjectSlug: subject.slug,
          classLevel: classScope,
          topicIds: validIds.length > 0 ? validIds : undefined,
          difficulty,
          questionFormat,
          questionCount,
          timed,
          weakTopicsOnly,
          generateVariants,
        }),
      });
      if (!res.ok) {
        const err = await res.json();
        showToast(err.error ?? "Could not generate quiz.", "warn");
        return;
      }
      const data = await res.json();
      const created: QuizAttemptRecord = data.attempt;
      setAttempt(created);
      setAnswers(created.answersJson ?? {});
      setCurrentIdx(0);
      setRevealedHints(new Set());
      setSecondsLeft(created.timeLimitSeconds);
      setShowHistory(false);
      showToast(
        `Generated ${created.itemsSnapshotJson.length} scenario items`,
        "success"
      );
      void loadHistory();
    } finally {
      setGenerating(false);
    }
  };

  const handleSubmit = useCallback(
    async (customAnswers?: Record<string, QuizAnswerEntry>) => {
      if (!attempt || submitting) return;
      setSubmitting(true);
      try {
        const payload = customAnswers ?? answers;
        const res = await fetch(`/api/quizzes/${attempt.id}/submit`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ answers: payload }),
        });
        if (res.ok) {
          const data = await res.json();
          setAttempt(data.attempt);
          setAnswers(data.attempt.answersJson ?? {});
          setSecondsLeft(null);
          showToast(
            `Graded: ${data.attempt.totalScore}/${data.attempt.maxScore} (${data.attempt.competencyLevel})`,
            "success"
          );
          await Promise.all([loadHistory(), refreshPreferences(), onRefreshTopics()]);
        }
      } finally {
        setSubmitting(false);
      }
    },
    [answers, attempt, loadHistory, onRefreshTopics, refreshPreferences, showToast, submitting]
  );

  // Live exam countdown timer
  useEffect(() => {
    if (!attempt || attempt.status !== "in_progress" || secondsLeft === null) return;
    const id = window.setTimeout(() => {
      if (secondsLeft <= 1) {
        setSecondsLeft(0);
        showToast("Time is up! Submitting quiz for UNEB rubric grading.", "warn");
        void handleSubmit();
      } else {
        setSecondsLeft(secondsLeft - 1);
      }
    }, 1000);
    return () => window.clearTimeout(id);
  }, [attempt, handleSubmit, secondsLeft, showToast]);

  const openAttempt = async (id: number) => {
    const res = await fetch(`/api/quizzes/${id}`, { cache: "no-store" });
    if (res.ok) {
      const data = await res.json();
      setAttempt(data.attempt);
      setAnswers(data.attempt.answersJson ?? {});
      setCurrentIdx(0);
      setSecondsLeft(
        data.attempt.status === "in_progress"
          ? data.attempt.timeLimitSeconds
          : null
      );
      setShowHistory(false);
    }
  };

  const deleteAttempt = async (id: number) => {
    const res = await fetch(`/api/quizzes/${id}`, { method: "DELETE" });
    if (res.ok) {
      setHistory((prev) => prev.filter((h) => h.id !== id));
      if (attempt?.id === id) setAttempt(null);
      showToast("Quiz attempt removed");
      void refreshPreferences();
    }
  };

  const updateAnswer = (itemKey: string, patch: Partial<QuizAnswerEntry>) => {
    setAnswers((prev) => ({
      ...prev,
      [itemKey]: {
        ...(prev[itemKey] ?? {}),
        ...patch,
      },
    }));
  };

  const evalSafeCalc = () => {
    const trimmed = calcExpr.trim();
    if (!trimmed) return;
    // Allow only numbers, arithmetic operators, parentheses, decimal points, spaces, and ^
    if (!/^[0-9+\-*/().^\s]+$/.test(trimmed)) {
      setCalcOut("Use digits & + - * / ( ) ^ only");
      return;
    }
    try {
      const jsExpr = trimmed.replace(/\^/g, "**");
      const val = Function(`"use strict"; return (${jsExpr});`)();
      if (typeof val === "number" && Number.isFinite(val)) {
        setCalcOut(String(Number(val.toFixed(6))));
      } else {
        setCalcOut("Invalid math expression");
      }
    } catch {
      setCalcOut("Check parentheses/syntax");
    }
  };

  const readScenarioAloud = (item: QuizAttemptItemSnapshot) => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(
      `Scenario: ${item.scenarioText}. Task: ${item.taskPrompt}`
    );
    u.rate = 0.96;
    window.speechSynthesis.speak(u);
  };

  // === VIEW 1: GENERATOR CONFIGURATION ===
  if (!attempt) {
    return (
      <div className="mx-auto max-w-3xl space-y-5 pb-10">
        <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--surface)] overflow-hidden shadow-[0_1px_3px_rgba(0,0,0,0.03)]">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-hairline)] bg-[var(--surface-subtle)]/60 px-5 py-4">
            <div className="flex items-center gap-2.5">
              <span
                className={cn(
                  "flex h-9 w-9 items-center justify-center rounded-lg",
                  dm.iconBgClass
                )}
              >
                <Sparkles className="h-[18px] w-[18px]" />
              </span>
              <div>
                <h1 className="text-base font-bold text-[var(--ink-primary)]">
                  Advanced Scenario Quiz Generator
                </h1>
                <p className="text-xs text-[var(--ink-muted)]">
                  {subject.name} ({subject.code}) · 100% UNEB scenario-based items with 1–3 rubric
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setShowHistory((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--surface)] px-3 py-1.5 text-xs font-medium text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] cursor-pointer"
            >
              <History className="h-3.5 w-3.5" />
              Past Attempts ({history.length})
            </button>
          </div>

          <div className="p-5 sm:p-6 space-y-5">
            {/* Class Scope */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="text-xs font-semibold uppercase tracking-wider text-[var(--ink-muted)]">
                  1. Class Level &amp; Topics
                </label>
                <div className="flex items-center gap-1">
                  {subject.classes.map((cls) => (
                    <button
                      key={cls}
                      type="button"
                      onClick={() => {
                        setClassScope(cls);
                        setSelectedTopicIds([]);
                      }}
                      className={cn(
                        "rounded-md border px-2 py-0.5 font-mono text-[11px] font-medium cursor-pointer",
                        classScope === cls
                          ? "border-teal-600 bg-teal-700 text-white dark:bg-teal-500 dark:text-slate-950"
                          : "border-[var(--border-hairline)] text-[var(--ink-secondary)] hover:bg-[var(--surface-subtle)]"
                      )}
                    >
                      {cls}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => {
                      setClassScope("ALL");
                      setSelectedTopicIds([]);
                    }}
                    className={cn(
                      "rounded-md border px-2 py-0.5 text-[11px] font-medium cursor-pointer",
                      classScope === "ALL"
                        ? "border-slate-900 bg-slate-900 text-white dark:bg-slate-200 dark:text-slate-950"
                        : "border-[var(--border-hairline)] text-[var(--ink-secondary)] hover:bg-[var(--surface-subtle)]"
                    )}
                  >
                    All
                  </button>
                </div>
              </div>

              <div className="flex flex-wrap gap-1.5 max-h-40 overflow-y-auto rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-subtle)]/45 p-2.5">
                <button
                  type="button"
                  onClick={() => setSelectedTopicIds([])}
                  className={cn(
                    "rounded-lg border px-2.5 py-1 text-xs font-medium transition cursor-pointer",
                    selectedTopicIds.length === 0
                      ? "border-teal-600 bg-teal-600/12 text-teal-800 dark:border-teal-400 dark:text-teal-300"
                      : "border-[var(--border-hairline)] bg-[var(--surface)] text-[var(--ink-secondary)]"
                  )}
                >
                  All {eligibleTopics.length} Topics
                </button>
                {eligibleTopics.map((t) => {
                  const picked = selectedTopicIds.includes(t.id);
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => toggleTopicId(t.id)}
                      className={cn(
                        "inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs transition cursor-pointer",
                        picked
                          ? "border-teal-600 bg-teal-700 text-white dark:bg-teal-500 dark:text-slate-950 font-medium"
                          : "border-[var(--border-hairline)] bg-[var(--surface)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
                      )}
                    >
                      {picked && <Check className="h-3 w-3" />}
                      <span>{t.title}</span>
                      {classScope === "ALL" && (
                        <span className="font-mono text-[10px] opacity-75">
                          {t.classLevel}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Difficulty, Format & Count */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="space-y-1.5">
                <label className="block text-xs font-semibold uppercase tracking-wider text-[var(--ink-muted)]">
                  2. Competency Tier
                </label>
                <div className="grid grid-cols-2 gap-1.5">
                  {(
                    [
                      { id: "mixed", label: "Mixed Exam" },
                      { id: "basic", label: "Basic (1)" },
                      { id: "moderate", label: "Moderate (2)" },
                      { id: "outstanding", label: "Outstanding (3)" },
                    ] as const
                  ).map((d) => (
                    <button
                      key={d.id}
                      type="button"
                      onClick={() => setDifficulty(d.id)}
                      className={cn(
                        "rounded-lg border px-2 py-1.5 text-xs font-medium transition cursor-pointer",
                        difficulty === d.id
                          ? "border-teal-600 bg-teal-600/12 text-teal-800 dark:border-teal-400 dark:text-teal-300"
                          : "border-[var(--border-hairline)] text-[var(--ink-secondary)] hover:bg-[var(--surface-subtle)]"
                      )}
                    >
                      {d.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-semibold uppercase tracking-wider text-[var(--ink-muted)]">
                  3. Scenario Format
                </label>
                <div className="space-y-1.5">
                  {(
                    [
                      { id: "mixed", label: "Mixed (MCQ + AOI)" },
                      { id: "scenario_mcq", label: "Scenario MCQ" },
                      { id: "scenario_structured", label: "Structured AOI" },
                    ] as const
                  ).map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setQuestionFormat(f.id)}
                      className={cn(
                        "w-full rounded-lg border px-2.5 py-1.5 text-left text-xs font-medium transition cursor-pointer",
                        questionFormat === f.id
                          ? "border-teal-600 bg-teal-600/12 text-teal-800 dark:border-teal-400 dark:text-teal-300"
                          : "border-[var(--border-hairline)] text-[var(--ink-secondary)] hover:bg-[var(--surface-subtle)]"
                      )}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-semibold uppercase tracking-wider text-[var(--ink-muted)]">
                  4. Scenario Count
                </label>
                <div className="grid grid-cols-3 gap-1.5">
                  {[3, 4, 5, 8, 10, 12].map((n) => (
                    <button
                      key={n}
                      type="button"
                      onClick={() => setQuestionCount(n)}
                      className={cn(
                        "rounded-lg border py-1.5 font-mono text-xs font-semibold transition cursor-pointer",
                        questionCount === n
                          ? "border-teal-600 bg-teal-700 text-white dark:bg-teal-500 dark:text-slate-950"
                          : "border-[var(--border-hairline)] text-[var(--ink-secondary)] hover:bg-[var(--surface-subtle)]"
                      )}
                    >
                      {n}
                    </button>
                  ))}
                </div>
                <p className="text-[11px] text-[var(--ink-muted)] pt-1">
                  Est. {questionCount * 3} min UNEB pace
                </p>
              </div>
            </div>

            {/* Smart Functional Toggle Chips */}
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => setTimed((v) => !v)}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition cursor-pointer",
                  timed
                    ? "border-teal-600/50 bg-teal-50 text-teal-800 dark:border-teal-500/40 dark:bg-teal-950/40 dark:text-teal-300"
                    : "border-[var(--border-hairline)] text-[var(--ink-secondary)]"
                )}
              >
                <Timer className="h-3.5 w-3.5" />
                Exam Timer: {timed ? "On" : "Off"}
              </button>

              <button
                type="button"
                onClick={() => setWeakTopicsOnly((v) => !v)}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition cursor-pointer",
                  weakTopicsOnly
                    ? "border-amber-600/50 bg-amber-50 text-amber-800 dark:border-amber-500/40 dark:bg-amber-950/40 dark:text-amber-300"
                    : "border-[var(--border-hairline)] text-[var(--ink-secondary)]"
                )}
              >
                <Target className="h-3.5 w-3.5" />
                Unmastered Topics Only
              </button>

              <button
                type="button"
                onClick={() => setGenerateVariants((v) => !v)}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition cursor-pointer",
                  generateVariants
                    ? "border-indigo-600/50 bg-indigo-50 text-indigo-800 dark:border-indigo-500/40 dark:bg-indigo-950/40 dark:text-indigo-300"
                    : "border-[var(--border-hairline)] text-[var(--ink-secondary)]"
                )}
              >
                <Shuffle className="h-3.5 w-3.5" />
                Synthesize Fresh Scenario Variants
              </button>
            </div>

            <div className="pt-2 flex items-center justify-between border-t border-[var(--border-hairline)]">
              <span className="text-xs text-[var(--ink-muted)]">
                {selectedTopicIds.length === 0
                  ? `Drawing from all ${eligibleTopics.length} topics`
                  : `${selectedTopicIds.length} topic${selectedTopicIds.length === 1 ? "" : "s"} selected`}
              </span>
              <button
                type="button"
                disabled={generating}
                onClick={() => void handleGenerate()}
                className="inline-flex items-center gap-2 rounded-xl bg-teal-700 px-5 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-teal-600 disabled:opacity-50 transition cursor-pointer dark:bg-teal-500 dark:text-slate-950"
              >
                <Sparkles className="h-4 w-4" />
                {generating ? "Generating Paper…" : "Generate Scenario Quiz"}
              </button>
            </div>
          </div>
        </div>

        {/* Past Attempts Inline List */}
        {(showHistory || history.length > 0) && (
          <section className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--surface)] p-4 sm:p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-xs font-bold uppercase tracking-wider text-[var(--ink-muted)]">
                Recent {subject.name} Quiz Attempts
              </h2>
              <span className="font-mono text-[11px] text-[var(--ink-muted)]">
                {history.length} saved
              </span>
            </div>
            {history.length === 0 ? (
              <p className="text-xs text-[var(--ink-muted)] py-3 text-center">
                No quizzes generated for {subject.name} yet.
              </p>
            ) : (
              <div className="space-y-2">
                {history.slice(0, showHistory ? 20 : 4).map((h) => (
                  <div
                    key={h.id}
                    className="flex items-center justify-between gap-3 rounded-xl border border-[var(--border-hairline)] px-3.5 py-2.5 hover:bg-[var(--surface-subtle)] transition"
                  >
                    <button
                      type="button"
                      onClick={() => void openAttempt(h.id)}
                      className="min-w-0 flex-1 text-left cursor-pointer"
                    >
                      <p className="text-xs font-semibold text-[var(--ink-primary)] truncate">
                        {h.title}
                      </p>
                      <p className="text-[11px] text-[var(--ink-muted)] capitalize">
                        {h.difficulty} · {h.questionFormat.replace("_", " ")} ·{" "}
                        {h.status === "completed"
                          ? `${h.competencyLevel} (${h.totalScore}/${h.maxScore})`
                          : "In progress — click to resume"}
                      </p>
                    </button>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => void openAttempt(h.id)}
                        className="rounded-lg border border-[var(--border-hairline)] bg-[var(--surface)] px-2.5 py-1 text-[11px] font-medium text-[var(--ink-primary)] cursor-pointer"
                      >
                        {h.status === "completed" ? "Review" : "Resume"}
                      </button>
                      <button
                        type="button"
                        aria-label="Delete quiz attempt"
                        onClick={() => void deleteAttempt(h.id)}
                        className="rounded-lg p-1.5 text-[var(--ink-muted)] hover:text-rose-600 cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        )}
      </div>
    );
  }

  // === VIEW 2: GRADED RESULTS & UNEB RUBRIC REVIEW ===
  if (attempt.status === "completed") {
    const avgOn3 =
      attempt.maxScore > 0
        ? ((attempt.totalScore / attempt.maxScore) * 3).toFixed(2)
        : "0.00";
    const pct =
      attempt.maxScore > 0
        ? Math.round((attempt.totalScore / attempt.maxScore) * 100)
        : 0;
    const toneClass =
      attempt.competencyLevel === "Outstanding"
        ? "border-emerald-300 bg-emerald-50/70 text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/30 dark:text-emerald-200"
        : attempt.competencyLevel === "Moderate"
          ? "border-amber-300 bg-amber-50/70 text-amber-900 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-200"
          : "border-rose-300 bg-rose-50/70 text-rose-900 dark:border-rose-800 dark:bg-rose-950/30 dark:text-rose-200";

    const handleSelfScore = (itemKey: string, score: number) => {
      const updated: Record<string, QuizAnswerEntry> = {
        ...answers,
        [itemKey]: {
          ...(answers[itemKey] ?? {}),
          selfScore: score,
        },
      };
      setAnswers(updated);
      void handleSubmit(updated);
    };

    return (
      <div className="mx-auto max-w-3xl space-y-5 pb-12">
        <div className={cn("rounded-2xl border p-5 sm:p-6 space-y-4", toneClass)}>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-1">
              <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider">
                <Award className="h-4 w-4" />
                UNEB Competency Result
              </span>
              <h1 className="text-xl sm:text-2xl font-bold">
                {attempt.competencyLevel} ({avgOn3} / 3.00)
              </h1>
              <p className="text-xs opacity-85">{attempt.title}</p>
            </div>
            <div className="text-right font-mono">
              <p className="text-2xl font-bold">
                {attempt.totalScore}/{attempt.maxScore}
              </p>
              <p className="text-xs opacity-80">{pct}% score</p>
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setAttempt(null)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-600 cursor-pointer dark:bg-teal-500 dark:text-slate-950"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              New Scenario Quiz
            </button>
            <button
              type="button"
              onClick={() => onSwitchMode("flashcards")}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--surface)] px-4 py-2 text-xs font-medium text-[var(--ink-primary)] hover:bg-[var(--surface-subtle)] cursor-pointer"
            >
              <Layers className="h-3.5 w-3.5" />
              Reinforce with Flashcards
            </button>
          </div>
        </div>

        {/* Item-by-Item Marking Guide */}
        <div className="space-y-4">
          {attempt.itemsSnapshotJson.map((item, idx) => {
            const ans = answers[item.itemKey] ?? {};
            const sc = ans.awardedScore ?? 0;
            return (
              <div
                key={item.itemKey}
                className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--surface)] p-5 space-y-3.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs">
                    <span className="font-mono font-bold text-[var(--ink-primary)]">
                      Q{idx + 1}
                    </span>
                    <span className="text-[var(--ink-muted)]">
                      {item.topicTitle} · {item.classLevel}
                    </span>
                  </div>
                  <span
                    className={cn(
                      "rounded-full border px-2.5 py-0.5 font-mono text-xs font-semibold",
                      sc >= 3
                        ? "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300"
                        : sc === 2
                          ? "border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-300"
                          : "border-rose-200 bg-rose-50 text-rose-800 dark:border-rose-800 dark:bg-rose-950/50 dark:text-rose-300"
                    )}
                  >
                    Score {sc}/{item.maxScore}
                  </span>
                </div>

                <p className="font-serif text-sm leading-relaxed text-[var(--ink-secondary)]">
                  {item.scenarioText}
                </p>
                <p className="text-sm font-semibold text-[var(--ink-primary)] whitespace-pre-line">
                  {item.taskPrompt}
                </p>

                {item.questionType === "scenario_mcq" && item.options ? (
                  <div className="space-y-1.5">
                    {item.options.map((opt, oi) => {
                      const isCorrect = oi === item.correctOptionIndex;
                      const isChosen = oi === ans.selectedOption;
                      return (
                        <div
                          key={oi}
                          className={cn(
                            "rounded-lg border px-3 py-2 text-xs flex items-start gap-2",
                            isCorrect
                              ? "border-emerald-400 bg-emerald-50/80 text-emerald-950 dark:border-emerald-700 dark:bg-emerald-950/35 dark:text-emerald-100"
                              : isChosen
                                ? "border-rose-300 bg-rose-50/80 text-rose-900 dark:border-rose-800 dark:bg-rose-950/35 dark:text-rose-200"
                                : "border-[var(--border-hairline)] text-[var(--ink-secondary)]"
                          )}
                        >
                          <span className="font-mono font-bold">
                            {String.fromCharCode(65 + oi)}.
                          </span>
                          <span>{opt}</span>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    <div className="rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-subtle)] p-3 text-xs">
                      <p className="font-semibold text-[var(--ink-muted)] mb-1">
                        Your Written Response:
                      </p>
                      <p className="text-[var(--ink-primary)] whitespace-pre-line">
                        {ans.textResponse?.trim() || "(No response written)"}
                      </p>
                    </div>
                    {/* Interactive UNEB 1–3 Self-Assessment Adjustment */}
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--border-hairline)] px-3 py-2 text-xs">
                      <span className="text-[var(--ink-secondary)]">
                        Self-grade against UNEB Rubric:
                      </span>
                      <div className="flex items-center gap-1.5">
                        {[1, 2, 3].map((s) => (
                          <button
                            key={s}
                            type="button"
                            disabled={submitting}
                            onClick={() => handleSelfScore(item.itemKey, s)}
                            className={cn(
                              "rounded-md border px-2.5 py-1 font-mono text-[11px] font-semibold cursor-pointer",
                              sc === s
                                ? "border-teal-600 bg-teal-700 text-white dark:bg-teal-500 dark:text-slate-950"
                                : "border-[var(--border-hairline)] hover:bg-[var(--surface-subtle)]"
                            )}
                          >
                            {s}/3
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                )}

                {ans.feedback && (
                  <p className="text-xs font-medium text-teal-800 dark:text-teal-300">
                    {ans.feedback}
                  </p>
                )}

                <div className="rounded-xl border border-emerald-200/70 bg-emerald-50/45 p-3.5 text-xs space-y-2 dark:border-emerald-800/50 dark:bg-emerald-950/20">
                  <p className="font-bold text-emerald-900 dark:text-emerald-300">
                    Model Examiner Response:
                  </p>
                  <p className="text-[var(--ink-primary)] whitespace-pre-line leading-relaxed">
                    {item.modelAnswer}
                  </p>
                  <p className="text-[11px] text-[var(--ink-secondary)] border-t border-emerald-200/60 dark:border-emerald-800/40 pt-2">
                    <span className="font-semibold">Score 3 Guide:</span>{" "}
                    {item.rubric.outstanding}
                  </p>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  // === VIEW 3: ACTIVE SCENARIO EXAM PLAYER ===
  const items = attempt.itemsSnapshotJson;
  const item = items[currentIdx];
  const ans = answers[item.itemKey] ?? {};
  const isFlagged = Boolean(ans.flagged);
  const hintOpen = revealedHints.has(item.itemKey);
  const answeredCount = items.filter((it) => {
    const a = answers[it.itemKey];
    if (!a) return false;
    return it.questionType === "scenario_mcq"
      ? a.selectedOption !== undefined
      : (a.textResponse ?? "").trim().length > 0;
  }).length;

  return (
    <div className="mx-auto max-w-3xl space-y-4 pb-12">
      {/* Exam Header Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--surface)] px-3.5 py-2.5">
        <div className="flex items-center gap-1.5 overflow-x-auto">
          {items.map((it, idx) => {
            const a = answers[it.itemKey];
            const done =
              it.questionType === "scenario_mcq"
                ? a?.selectedOption !== undefined
                : (a?.textResponse ?? "").trim().length > 0;
            return (
              <button
                key={it.itemKey}
                type="button"
                onClick={() => setCurrentIdx(idx)}
                className={cn(
                  "relative flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border font-mono text-xs font-semibold transition cursor-pointer",
                  idx === currentIdx
                    ? "border-teal-600 bg-teal-700 text-white dark:bg-teal-500 dark:text-slate-950"
                    : done
                      ? "border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300"
                      : "border-[var(--border-hairline)] text-[var(--ink-muted)] hover:bg-[var(--surface-subtle)]"
                )}
              >
                {idx + 1}
                {a?.flagged && (
                  <span className="absolute -top-1 -right-1 h-2 w-2 rounded-full bg-amber-500" />
                )}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-1">
          {secondsLeft !== null && (
            <span
              className={cn(
                "mr-1 inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 font-mono text-xs font-semibold",
                secondsLeft < 120
                  ? "border-rose-300 bg-rose-50 text-rose-700 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-300"
                  : "border-[var(--border-hairline)] bg-[var(--surface-subtle)] text-[var(--ink-primary)]"
              )}
            >
              <Clock className="h-3.5 w-3.5" />
              {formatDuration(secondsLeft)}
            </span>
          )}
          <IconButton
            size="sm"
            label={isFlagged ? "Unflag Scenario" : "Flag for Review"}
            active={isFlagged}
            onClick={() => updateAnswer(item.itemKey, { flagged: !isFlagged })}
          >
            <Flag className={cn("h-4 w-4", isFlagged && "fill-amber-400 text-amber-600")} />
          </IconButton>
          {profile.showHints && (
            <IconButton
              size="sm"
              label="Show Approach Hint"
              active={hintOpen}
              onClick={() => {
                setRevealedHints((prev) => {
                  const next = new Set(prev);
                  if (next.has(item.itemKey)) next.delete(item.itemKey);
                  else next.add(item.itemKey);
                  return next;
                });
                updateAnswer(item.itemKey, { usedHint: true });
              }}
            >
              <Lightbulb className="h-4 w-4" />
            </IconButton>
          )}
          <IconButton
            size="sm"
            label="Read Scenario Aloud"
            onClick={() => readScenarioAloud(item)}
          >
            <Volume2 className="h-4 w-4" />
          </IconButton>
          <IconButton
            size="sm"
            label="Quick Calculator Scratchpad"
            active={showCalc}
            onClick={() => setShowCalc((v) => !v)}
          >
            <Calculator className="h-4 w-4" />
          </IconButton>
          <IconButton
            size="sm"
            label={focusMode ? "Exit Focus Mode" : "Focus Exam Mode"}
            active={focusMode}
            onClick={() => setFocusMode(!focusMode)}
          >
            <Maximize2 className="h-4 w-4" />
          </IconButton>
          <IconButton
            size="sm"
            label="Close Quiz (Saved as In Progress)"
            onClick={() => setAttempt(null)}
          >
            <X className="h-4 w-4" />
          </IconButton>
        </div>
      </div>

      {/* Inline Calculator Scratchpad */}
      {showCalc && (
        <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--surface)] p-3 flex flex-wrap items-center gap-2">
          <Calculator className="h-4 w-4 text-teal-600 shrink-0" />
          <input
            type="text"
            value={calcExpr}
            onChange={(e) => setCalcExpr(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && evalSafeCalc()}
            placeholder="Quick calc e.g. (5600 / 240) or 40 * 0.781"
            className="flex-1 min-w-[180px] rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-subtle)] px-3 py-1.5 font-mono text-xs text-[var(--ink-primary)] focus:outline-none"
          />
          <button
            type="button"
            onClick={evalSafeCalc}
            className="rounded-lg bg-teal-700 px-3 py-1.5 text-xs font-medium text-white cursor-pointer"
          >
            =
          </button>
          {calcOut && (
            <span className="font-mono text-xs font-bold text-teal-700 dark:text-teal-300 px-2">
              {calcOut}
            </span>
          )}
        </div>
      )}

      {/* Scenario Question Card */}
      <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--surface)] p-5 sm:p-7 space-y-5 shadow-[0_1px_3px_rgba(0,0,0,0.03)]">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={cn(
                "rounded-full border px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider",
                dm.badgeClass
              )}
            >
              Item {currentIdx + 1} of {items.length} · {item.commandVerb}
            </span>
            <span className="font-mono text-[11px] text-[var(--ink-muted)]">
              {item.classLevel} · {item.topicTitle}
            </span>
            {item.isVariant && (
              <span className="rounded-md bg-indigo-50 border border-indigo-200 px-1.5 py-0.5 text-[10px] font-medium text-indigo-700 dark:bg-indigo-950/50 dark:border-indigo-800 dark:text-indigo-300">
                Fresh Variant
              </span>
            )}
          </div>
          <span className="rounded-md bg-[var(--surface-subtle)] px-2 py-0.5 font-mono text-[10px] capitalize text-[var(--ink-secondary)]">
            {item.difficulty} · {item.maxScore} pts
          </span>
        </div>

        {/* Scenario Vignette */}
        <div
          className={cn(
            "rounded-xl border border-l-4 border-[var(--border-hairline)] bg-[var(--surface-scenario)] p-4 sm:p-5",
            dm.borderAccentClass
          )}
        >
          <p className="font-serif text-[15.5px] sm:text-base leading-[1.72] text-[var(--ink-primary)]">
            {item.scenarioText}
          </p>
        </div>

        {/* Task Prompt */}
        <div className="space-y-1">
          <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--ink-muted)]">
            Task
          </p>
          <p className="text-sm sm:text-[15px] font-semibold text-[var(--ink-primary)] whitespace-pre-line leading-relaxed">
            {item.taskPrompt}
          </p>
        </div>

        {hintOpen && (
          <div className="rounded-lg border border-amber-200 bg-amber-50/80 px-3.5 py-2.5 text-xs text-amber-900 dark:border-amber-800/60 dark:bg-amber-950/30 dark:text-amber-200">
            <span className="font-semibold">Examiner Approach Hint: </span>
            {item.hintText}
          </div>
        )}

        {/* Answer Input Area */}
        {item.questionType === "scenario_mcq" && item.options ? (
          <div className="space-y-2.5">
            {item.options.map((opt, oi) => {
              const chosen = ans.selectedOption === oi;
              return (
                <button
                  key={oi}
                  type="button"
                  onClick={() =>
                    updateAnswer(item.itemKey, { selectedOption: oi })
                  }
                  className={cn(
                    "flex w-full items-start gap-3 rounded-xl border p-3.5 text-left text-xs sm:text-sm transition cursor-pointer",
                    chosen
                      ? "border-teal-600 bg-teal-50/80 text-teal-950 ring-1 ring-teal-600/30 dark:border-teal-400 dark:bg-teal-950/35 dark:text-teal-100"
                      : "border-[var(--border-hairline)] bg-[var(--surface)] text-[var(--ink-primary)] hover:bg-[var(--surface-subtle)]"
                  )}
                >
                  <span
                    className={cn(
                      "flex h-6 w-6 shrink-0 items-center justify-center rounded-md font-mono text-xs font-bold",
                      chosen
                        ? "bg-teal-700 text-white dark:bg-teal-400 dark:text-slate-950"
                        : "bg-[var(--surface-subtle)] text-[var(--ink-secondary)]"
                    )}
                  >
                    {String.fromCharCode(65 + oi)}
                  </span>
                  <span className="leading-relaxed">{opt}</span>
                </button>
              );
            })}
          </div>
        ) : (
          <div className="space-y-2">
            <textarea
              rows={6}
              value={ans.textResponse ?? ""}
              onChange={(e) =>
                updateAnswer(item.itemKey, { textResponse: e.target.value })
              }
              placeholder="Write your structured UNEB scenario response here — address (a) and (b), cite evidence from the scenario, apply the relevant principle/formula, and justify your recommendation..."
              className="w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-subtle)]/50 p-3.5 text-sm text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] focus:outline-none focus:ring-2 focus:ring-teal-500/40"
            />
            <div className="flex items-center justify-between text-[11px] text-[var(--ink-muted)]">
              <span>Graded on UNEB 1–3 Competency Scale (with rubric self-check)</span>
              <span className="font-mono">
                {(ans.textResponse ?? "").trim().split(/\s+/).filter(Boolean).length}{" "}
                words
              </span>
            </div>
          </div>
        )}
      </div>

      {/* Bottom Controls */}
      <div className="flex items-center justify-between gap-3">
        <button
          type="button"
          disabled={currentIdx === 0}
          onClick={() => setCurrentIdx((i) => Math.max(0, i - 1))}
          className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--surface)] px-4 py-2.5 text-xs font-medium text-[var(--ink-secondary)] disabled:opacity-40 cursor-pointer"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Previous
        </button>

        <span className="text-xs text-[var(--ink-muted)] font-mono">
          {answeredCount}/{items.length} answered
        </span>

        {currentIdx < items.length - 1 ? (
          <button
            type="button"
            onClick={() =>
              setCurrentIdx((i) => Math.min(items.length - 1, i + 1))
            }
            className="inline-flex items-center gap-1.5 rounded-xl bg-teal-700 px-4 py-2.5 text-xs font-semibold text-white hover:bg-teal-600 cursor-pointer dark:bg-teal-500 dark:text-slate-950"
          >
            Next Scenario
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        ) : (
          <button
            type="button"
            disabled={submitting}
            onClick={() => void handleSubmit()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-5 py-2.5 text-xs font-semibold text-white hover:bg-emerald-600 disabled:opacity-50 cursor-pointer dark:bg-emerald-500 dark:text-slate-950"
          >
            {submitting ? (
              <CheckCircle2 className="h-3.5 w-3.5 animate-pulse" />
            ) : (
              <Send className="h-3.5 w-3.5" />
            )}
            {submitting ? "Grading…" : "Submit & Grade"}
          </button>
        )}
      </div>
    </div>
  );
}
