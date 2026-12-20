"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Image from "next/image";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Award,
  Bookmark,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Highlighter,
  Layers,
  MapPin,
  Printer,
  Save,
  Sparkles,
  StickyNote,
  Type,
  Volume2,
  VolumeX,
} from "lucide-react";
import { useApp } from "@/components/AppProvider";
import { IconButton } from "@/components/SubjectIcon";
import { DEPARTMENT_META } from "@/lib/constants";
import { cn } from "@/lib/utils";
import type {
  StudioSubject,
  StudioTopic,
  StudyMode,
  TopicSummaryPayload,
} from "./types";

interface SummaryViewProps {
  subject: StudioSubject;
  topic: StudioTopic;
  prevTopic: StudioTopic | null;
  nextTopic: StudioTopic | null;
  onSelectTopic: (topic: StudioTopic) => void;
  onSwitchMode: (mode: StudyMode) => void;
  onTopicMetaChange: (
    topicId: number,
    patch: Partial<Pick<StudioTopic, "status" | "isBookmarked" | "hasNote" | "bestScore">>
  ) => void;
}

function escapeRegExp(s: string) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function renderHighlightedText(
  text: string,
  terms: string[],
  enabled: boolean
): React.ReactNode {
  if (!enabled || terms.length === 0) return text;
  const cleaned = Array.from(
    new Set(terms.map((t) => t.trim()).filter((t) => t.length >= 3))
  ).sort((a, b) => b.length - a.length);
  if (cleaned.length === 0) return text;

  const regex = new RegExp(`(${cleaned.map(escapeRegExp).join("|")})`, "gi");
  const parts = text.split(regex);
  return parts.map((part, idx) => {
    const isMatch = cleaned.some(
      (t) => t.toLowerCase() === part.toLowerCase()
    );
    if (!isMatch) return part;
    return (
      <mark
        key={`${part}-${idx}`}
        className="rounded px-1 py-0.5 bg-amber-200/70 text-slate-900 dark:bg-amber-400/25 dark:text-amber-100 font-medium"
      >
        {part}
      </mark>
    );
  });
}

export function SummaryView({
  subject,
  topic,
  prevTopic,
  nextTopic,
  onSelectTopic,
  onSwitchMode,
  onTopicMetaChange,
}: SummaryViewProps) {
  const { profile, updatePreferences, refreshPreferences, showToast } = useApp();
  const dm = DEPARTMENT_META[subject.department];

  const [summary, setSummary] = useState<TopicSummaryPayload | null>(null);
  const [errorState, setErrorState] = useState<{ topicId: number; msg: string } | null>(null);
  const [isBookmarked, setIsBookmarked] = useState(topic.isBookmarked);
  const [status, setStatus] = useState<"not_started" | "in_progress" | "mastered">(
    topic.status
  );
  const [note, setNote] = useState("");
  const [showNote, setShowNote] = useState(false);
  const [savingNote, setSavingNote] = useState(false);
  const [rubricOverride, setRubricOverride] = useState<boolean | null>(null);
  const [showSolution, setShowSolution] = useState(true);
  const [speaking, setSpeaking] = useState(false);

  const showRubric = rubricOverride ?? profile.autoExpandRubric;
  const error = errorState?.topicId === topic.id ? errorState.msg : null;
  const loading = (!summary || summary.topicId !== topic.id) && !error;

  // Stop speech synthesis on unmount or topic change
  useEffect(() => {
    return () => {
      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, [topic.id]);

  useEffect(() => {
    let active = true;
    const targetId = topic.id;

    fetch(`/api/topics/${targetId}/summary`, { cache: "no-store" })
      .then((res) => {
        if (!res.ok) throw new Error("Failed to load scenario summary.");
        return res.json();
      })
      .then((data) => {
        if (!active) return;
        setSummary(data.summary);
        setErrorState(null);
        setSpeaking(false);
        setIsBookmarked(Boolean(data.isBookmarked));
        setStatus(data.progress?.status ?? "not_started");
        const existingNote = data.progress?.personalNote ?? "";
        setNote(existingNote);
        setShowNote(existingNote.trim().length > 0);
      })
      .catch((e) => {
        if (!active) return;
        setErrorState({
          topicId: targetId,
          msg: e instanceof Error ? e.message : "Unable to load summary.",
        });
      });

    return () => {
      active = false;
    };
  }, [topic.id]);

  const allKeyTerms = useMemo(() => {
    if (!summary) return [];
    const list: string[] = [];
    for (const c of summary.keyConcepts) {
      list.push(...c.keyTerms);
    }
    return Array.from(new Set(list));
  }, [summary]);

  const handleToggleBookmark = async () => {
    const optimistic = !isBookmarked;
    setIsBookmarked(optimistic);
    onTopicMetaChange(topic.id, { isBookmarked: optimistic });
    try {
      const res = await fetch("/api/bookmarks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ itemType: "topic", itemId: topic.id }),
      });
      if (res.ok) {
        const data = await res.json();
        setIsBookmarked(Boolean(data.isBookmarked));
        onTopicMetaChange(topic.id, { isBookmarked: Boolean(data.isBookmarked) });
        showToast(
          data.isBookmarked ? "Scenario saved to Bookmarks" : "Removed from Bookmarks",
          "success"
        );
        void refreshPreferences();
      }
    } catch {
      setIsBookmarked(!optimistic);
      onTopicMetaChange(topic.id, { isBookmarked: !optimistic });
    }
  };

  const handleToggleMastered = async () => {
    const next: "mastered" | "in_progress" =
      status === "mastered" ? "in_progress" : "mastered";
    setStatus(next);
    onTopicMetaChange(topic.id, {
      status: next,
      bestScore: next === "mastered" ? 3 : topic.bestScore,
    });
    try {
      const res = await fetch(`/api/topics/${topic.id}/summary`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: next }),
      });
      if (res.ok) {
        showToast(
          next === "mastered"
            ? "Topic marked as Mastered (Score 3)"
            : "Topic marked as In Progress",
          "success"
        );
        void refreshPreferences();
      }
    } catch {
      showToast("Could not update topic status", "warn");
    }
  };

  const handleSaveNote = useCallback(async () => {
    setSavingNote(true);
    try {
      const res = await fetch(`/api/topics/${topic.id}/summary`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ personalNote: note }),
      });
      if (res.ok) {
        onTopicMetaChange(topic.id, { hasNote: note.trim().length > 0 });
        showToast("Personal revision note saved", "success");
      }
    } finally {
      setSavingNote(false);
    }
  }, [note, onTopicMetaChange, showToast, topic.id]);

  const handleReadAloud = () => {
    if (!summary || typeof window === "undefined" || !("speechSynthesis" in window)) {
      showToast("Speech playback is not supported in this browser.", "warn");
      return;
    }
    if (speaking) {
      window.speechSynthesis.cancel();
      setSpeaking(false);
      return;
    }
    const text = `${summary.scenarioTitle}. Scenario: ${summary.scenarioContext}. ${summary.workedTask}. Model Response: ${summary.workedSolution}`;
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.rate = 0.96;
    utterance.onend = () => setSpeaking(false);
    utterance.onerror = () => setSpeaking(false);
    window.speechSynthesis.cancel();
    window.speechSynthesis.speak(utterance);
    setSpeaking(true);
    showToast("Reading scenario aloud…");
  };

  const handleCycleFont = () => {
    const order: Array<"sm" | "base" | "lg"> = ["sm", "base", "lg"];
    const next = order[(order.indexOf(profile.fontSize) + 1) % order.length];
    void updatePreferences({ fontSize: next });
    showToast(
      `Text size: ${next === "sm" ? "Compact" : next === "base" ? "Standard" : "Large"}`
    );
  };

  const proseSize =
    profile.fontSize === "sm"
      ? "text-[14px] leading-relaxed"
      : profile.fontSize === "lg"
        ? "text-[17.5px] leading-[1.75]"
        : "text-[15.5px] leading-[1.7]";

  if (loading) {
    return (
      <div className="mx-auto max-w-3xl space-y-4 py-6 animate-pulse">
        <div className="h-32 rounded-2xl bg-[var(--surface)] border border-[var(--border-hairline)]" />
        <div className="h-44 rounded-2xl bg-[var(--surface)] border border-[var(--border-hairline)]" />
        <div className="h-56 rounded-2xl bg-[var(--surface)] border border-[var(--border-hairline)]" />
      </div>
    );
  }

  if (error || !summary) {
    return (
      <div className="mx-auto max-w-2xl rounded-2xl border border-rose-200 bg-rose-50/70 p-6 text-center text-sm text-rose-700 dark:border-rose-900 dark:bg-rose-950/30 dark:text-rose-300">
        {error ?? "Scenario summary unavailable."}
      </div>
    );
  }

  return (
    <article className="print-full mx-auto max-w-3xl space-y-5 pb-10">
      {/* Compact Functional Icon Toolbar */}
      <div className="no-print flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--surface)] px-3 py-2">
        <div className="flex items-center gap-1">
          <IconButton
            size="sm"
            label={isBookmarked ? "Remove Bookmark" : "Bookmark Scenario"}
            active={isBookmarked}
            onClick={() => void handleToggleBookmark()}
          >
            <Bookmark
              className={cn("h-4 w-4", isBookmarked && "fill-current")}
            />
          </IconButton>

          <IconButton
            size="sm"
            label={speaking ? "Stop Reading Aloud" : "Read Scenario Aloud"}
            active={speaking}
            onClick={handleReadAloud}
          >
            {speaking ? (
              <VolumeX className="h-4 w-4" />
            ) : (
              <Volume2 className="h-4 w-4" />
            )}
          </IconButton>

          <IconButton
            size="sm"
            label={
              profile.highlightTerms
                ? "Hide Key-Term Highlights"
                : "Highlight Examiner Key Terms"
            }
            active={profile.highlightTerms}
            onClick={() =>
              void updatePreferences({ highlightTerms: !profile.highlightTerms })
            }
          >
            <Highlighter className="h-4 w-4" />
          </IconButton>

          <IconButton
            size="sm"
            label={`Cycle Text Size (${profile.fontSize})`}
            onClick={handleCycleFont}
          >
            <Type className="h-4 w-4" />
          </IconButton>

          <IconButton
            size="sm"
            label="Personal Study Note"
            active={showNote || note.trim().length > 0}
            onClick={() => setShowNote((v) => !v)}
          >
            <StickyNote className="h-4 w-4" />
          </IconButton>

          <IconButton
            size="sm"
            label="Print Exam-Ready Summary"
            onClick={() => window.print()}
          >
            <Printer className="h-4 w-4" />
          </IconButton>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => void handleToggleMastered()}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition cursor-pointer",
              status === "mastered"
                ? "border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300"
                : "border-[var(--border-hairline)] text-[var(--ink-secondary)] hover:bg-[var(--surface-subtle)] hover:text-[var(--ink-primary)]"
            )}
          >
            <CheckCircle2 className="h-3.5 w-3.5" />
            {status === "mastered" ? "Mastered" : "Mark Mastered"}
          </button>

          <button
            type="button"
            onClick={() => onSwitchMode("quiz")}
            title="Generate Scenario Quiz for this Topic"
            className="inline-flex items-center gap-1 rounded-lg bg-teal-700 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-teal-600 transition cursor-pointer dark:bg-teal-500 dark:text-slate-950"
          >
            <Sparkles className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Quiz Topic</span>
          </button>
        </div>
      </div>

      {/* Header Card with Department Editorial Illustration */}
      <div className="overflow-hidden rounded-2xl border border-[var(--border-hairline)] bg-[var(--surface)] shadow-[0_1px_3px_rgba(0,0,0,0.03)]">
        <div className="relative h-32 sm:h-36 w-full overflow-hidden bg-slate-900">
          <Image
            src={summary.imagePath ?? dm.image}
            alt={`${dm.label} illustration`}
            fill
            sizes="(max-width: 768px) 100vw, 768px"
            className="object-cover object-center opacity-65"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-slate-950/92 via-slate-950/55 to-slate-950/15" />
          <div className="absolute inset-x-0 bottom-0 p-4 sm:p-5 flex flex-col justify-end">
            <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-200/90 font-mono mb-1">
              <span className="rounded bg-white/15 px-1.5 py-0.5 backdrop-blur-sm">
                {subject.code} · {topic.classLevel} · Term {topic.term}
              </span>
              <span className="inline-flex items-center gap-1">
                <MapPin className="h-3 w-3" />
                {topic.contextLocation}
              </span>
              <span className="inline-flex items-center gap-1">
                <Clock className="h-3 w-3" />
                {summary.readTimeMinutes} min read
              </span>
            </div>
            <h1 className="text-lg sm:text-xl font-bold text-white leading-snug tracking-tight">
              {topic.title}
            </h1>
          </div>
        </div>

        <div className="px-4 sm:px-6 py-3.5 border-b border-[var(--border-hairline)] bg-[var(--surface-subtle)]/45">
          <p className="text-xs text-[var(--ink-secondary)]">
            <span className="font-mono text-[11px] font-semibold uppercase tracking-wide text-[var(--ink-muted)] mr-1.5">
              Competency ({topic.competencyCode}):
            </span>
            {topic.competencyStatement}
          </p>
        </div>

        {/* Authentic UNEB Scenario Vignette */}
        <div className="p-5 sm:p-6 space-y-5">
          <section
            className={cn(
              "rounded-xl border border-l-4 p-4 sm:p-5 space-y-3 bg-[var(--surface-scenario)]",
              dm.borderAccentClass,
              "border-[var(--border-hairline)]"
            )}
          >
            <div className="flex items-center justify-between gap-2">
              <span
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wide",
                  dm.badgeClass
                )}
              >
                Real-World UNEB Scenario
              </span>
              <span className="text-[11px] font-medium text-[var(--ink-muted)]">
                Case Study
              </span>
            </div>

            <p className={cn("font-serif text-[var(--ink-primary)]", proseSize)}>
              {renderHighlightedText(
                summary.scenarioContext,
                allKeyTerms,
                profile.highlightTerms
              )}
            </p>

            {/* Key Scenario Parameters Strip */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-2 border-t border-[var(--border-hairline)]/80">
              {summary.scenarioParameters.map((param) => (
                <div key={param.label} className="min-w-0">
                  <p className="text-[10px] uppercase tracking-wider text-[var(--ink-muted)]">
                    {param.label}
                  </p>
                  <p className="text-xs font-medium text-[var(--ink-primary)] truncate" title={param.value}>
                    {param.value}
                  </p>
                </div>
              ))}
            </div>
          </section>

          {/* Key Formula / Rule Bar */}
          {summary.formulasOrRules.length > 0 && (
            <section className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {summary.formulasOrRules.map((f) => (
                <div
                  key={f.label}
                  className="rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-subtle)]/70 px-3.5 py-2.5"
                >
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-[var(--ink-muted)]">
                    {f.label}
                  </p>
                  <p className="mt-0.5 font-mono text-xs sm:text-[13px] font-medium text-[var(--ink-primary)] break-words">
                    {f.expression}
                  </p>
                </div>
              ))}
            </section>
          )}

          {/* Contextual Concept Breakdown */}
          <section className="space-y-3">
            <h2 className="text-xs font-bold uppercase tracking-wider text-[var(--ink-muted)]">
              Concept Breakdown in Context
            </h2>
            <div className="space-y-3">
              {summary.keyConcepts.map((block) => (
                <div
                  key={block.heading}
                  className="rounded-xl border border-[var(--border-hairline)] p-4 space-y-2"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-sm font-semibold text-[var(--ink-primary)]">
                      {block.heading}
                    </h3>
                    <div className="flex flex-wrap gap-1">
                      {block.keyTerms.map((term) => (
                        <span
                          key={term}
                          className="rounded-md bg-[var(--surface-subtle)] px-2 py-0.5 font-mono text-[10px] text-[var(--ink-secondary)]"
                        >
                          {term}
                        </span>
                      ))}
                    </div>
                  </div>
                  <p className={cn("text-[var(--ink-secondary)]", proseSize)}>
                    {renderHighlightedText(
                      block.explanation,
                      allKeyTerms,
                      profile.highlightTerms
                    )}
                  </p>
                </div>
              ))}
            </div>
          </section>

          {/* Worked UNEB Scenario Task & Model Response */}
          <section className="rounded-xl border border-[var(--border-hairline)] overflow-hidden">
            <div className="bg-[var(--surface-subtle)] px-4 py-3 border-b border-[var(--border-hairline)] flex items-center justify-between gap-2">
              <span className="text-xs font-bold uppercase tracking-wider text-[var(--ink-primary)]">
                Worked Scenario Task &amp; Model Answer
              </span>
              <button
                type="button"
                onClick={() => setShowSolution((v) => !v)}
                className="no-print inline-flex items-center gap-1 text-xs font-medium text-teal-700 dark:text-teal-300 hover:underline cursor-pointer"
              >
                {showSolution ? "Hide Answer" : "Reveal Answer"}
                {showSolution ? (
                  <ChevronUp className="h-3.5 w-3.5" />
                ) : (
                  <ChevronDown className="h-3.5 w-3.5" />
                )}
              </button>
            </div>
            <div className="p-4 space-y-3">
              <p className="text-sm font-medium text-[var(--ink-primary)] leading-relaxed">
                {summary.workedTask}
              </p>
              {showSolution && (
                <div className="rounded-lg border border-emerald-200/80 bg-emerald-50/55 p-3.5 dark:border-emerald-800/50 dark:bg-emerald-950/20 whitespace-pre-line">
                  <p className={cn("font-serif text-[var(--ink-primary)]", proseSize)}>
                    {renderHighlightedText(
                      summary.workedSolution,
                      allKeyTerms,
                      profile.highlightTerms
                    )}
                  </p>
                </div>
              )}
            </div>
          </section>

          {/* UNEB 1–3 Competency Scoring Rubric */}
          <section className="rounded-xl border border-[var(--border-hairline)] overflow-hidden">
            <button
              type="button"
              onClick={() => setRubricOverride(!showRubric)}
              className="flex w-full items-center justify-between bg-[var(--surface-subtle)]/70 px-4 py-3 text-left cursor-pointer"
            >
              <span className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[var(--ink-primary)]">
                <Award className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                UNEB 1–3 Competency Scoring Guide
              </span>
              {showRubric ? (
                <ChevronUp className="h-4 w-4 text-[var(--ink-muted)]" />
              ) : (
                <ChevronDown className="h-4 w-4 text-[var(--ink-muted)]" />
              )}
            </button>
            {showRubric && (
              <div className="p-4 grid grid-cols-1 md:grid-cols-3 gap-2.5 text-xs">
                <div className="rounded-lg border border-emerald-200/90 bg-emerald-50/70 p-3 dark:border-emerald-800/60 dark:bg-emerald-950/25">
                  <p className="font-mono font-bold text-emerald-800 dark:text-emerald-300 mb-1">
                    3 / 3 · Outstanding
                  </p>
                  <p className="text-[var(--ink-secondary)] leading-relaxed">
                    {summary.rubric.outstanding.replace(/^Score 3 \(Outstanding\):\s*/i, "")}
                  </p>
                </div>
                <div className="rounded-lg border border-amber-200/90 bg-amber-50/70 p-3 dark:border-amber-800/60 dark:bg-amber-950/25">
                  <p className="font-mono font-bold text-amber-800 dark:text-amber-300 mb-1">
                    2 / 3 · Moderate
                  </p>
                  <p className="text-[var(--ink-secondary)] leading-relaxed">
                    {summary.rubric.moderate.replace(/^Score 2 \(Moderate\):\s*/i, "")}
                  </p>
                </div>
                <div className="rounded-lg border border-rose-200/90 bg-rose-50/70 p-3 dark:border-rose-800/60 dark:bg-rose-950/25">
                  <p className="font-mono font-bold text-rose-800 dark:text-rose-300 mb-1">
                    1 / 3 · Basic
                  </p>
                  <p className="text-[var(--ink-secondary)] leading-relaxed">
                    {summary.rubric.basic.replace(/^Score 1 \(Basic\):\s*/i, "")}
                  </p>
                </div>
              </div>
            )}
          </section>

          {/* Common Examiner Pitfalls */}
          <section className="rounded-xl border border-amber-200/80 bg-amber-50/55 p-4 dark:border-amber-800/50 dark:bg-amber-950/20 space-y-2">
            <h2 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-amber-800 dark:text-amber-300">
              <AlertTriangle className="h-3.5 w-3.5" />
              Common UNEB Marking Pitfalls to Avoid
            </h2>
            <ul className="space-y-1.5 text-xs sm:text-[13px] text-[var(--ink-secondary)] list-disc pl-5">
              {summary.pitfalls.map((p, i) => (
                <li key={i} className="leading-relaxed">
                  {p}
                </li>
              ))}
            </ul>
          </section>

          {/* Persisted Personal Study Note */}
          {showNote && (
            <section className="no-print rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-subtle)]/60 p-4 space-y-2.5">
              <div className="flex items-center justify-between">
                <label
                  htmlFor="topic-personal-note"
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--ink-primary)]"
                >
                  <StickyNote className="h-3.5 w-3.5 text-teal-600 dark:text-teal-400" />
                  Personal Revision Note (Saved automatically to your profile)
                </label>
                <button
                  type="button"
                  disabled={savingNote}
                  onClick={() => void handleSaveNote()}
                  className="inline-flex items-center gap-1 rounded-md bg-teal-700 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-teal-600 disabled:opacity-50 cursor-pointer"
                >
                  <Save className="h-3 w-3" />
                  {savingNote ? "Saving…" : "Save Note"}
                </button>
              </div>
              <textarea
                id="topic-personal-note"
                rows={3}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Jot down mnemonics, class teacher tips, or formula reminders for this topic..."
                className="w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--surface)] p-2.5 text-xs sm:text-sm text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] focus:outline-none focus:ring-2 focus:ring-teal-500/40"
              />
            </section>
          )}
        </div>
      </div>

      {/* Quick Mode Actions & Prev/Next Topic Footer */}
      <div className="no-print flex flex-wrap items-center justify-between gap-3 pt-1">
        <button
          type="button"
          disabled={!prevTopic}
          onClick={() => prevTopic && onSelectTopic(prevTopic)}
          className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--surface)] px-3.5 py-2 text-xs font-medium text-[var(--ink-secondary)] hover:bg-[var(--surface-subtle)] disabled:opacity-40 cursor-pointer"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span className="max-w-[160px] truncate">
            {prevTopic ? prevTopic.title : "First topic"}
          </span>
        </button>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => onSwitchMode("flashcards")}
            className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-300/80 bg-indigo-50 px-3 py-2 text-xs font-medium text-indigo-800 hover:bg-indigo-100 dark:border-indigo-700/70 dark:bg-indigo-950/40 dark:text-indigo-200 cursor-pointer"
          >
            <Layers className="h-3.5 w-3.5" />
            Flashcards ({topic.flashcardCount})
          </button>
          <button
            type="button"
            onClick={() => onSwitchMode("quiz")}
            className="inline-flex items-center gap-1.5 rounded-xl bg-teal-700 px-3.5 py-2 text-xs font-medium text-white hover:bg-teal-600 dark:bg-teal-500 dark:text-slate-950 cursor-pointer"
          >
            <Sparkles className="h-3.5 w-3.5" />
            Scenario Quiz
          </button>
        </div>

        <button
          type="button"
          disabled={!nextTopic}
          onClick={() => nextTopic && onSelectTopic(nextTopic)}
          className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--surface)] px-3.5 py-2 text-xs font-medium text-[var(--ink-secondary)] hover:bg-[var(--surface-subtle)] disabled:opacity-40 cursor-pointer"
        >
          <span className="max-w-[160px] truncate">
            {nextTopic ? nextTopic.title : "Last topic"}
          </span>
          <ArrowRight className="h-3.5 w-3.5" />
        </button>
      </div>
    </article>
  );
}
