"use client";

import { useCallback, useEffect, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Bookmark,
  CheckCircle2,
  Lightbulb,
  Plus,
  RotateCcw,
  Shuffle,
  Trash2,
  Volume2,
  X,
} from "lucide-react";
import type { ClassLevel, DifficultyLevel } from "@/db/schema";
import { useApp } from "@/components/AppProvider";
import { IconButton } from "@/components/SubjectIcon";
import { DEPARTMENT_META } from "@/lib/constants";
import { cn, type CardRating } from "@/lib/utils";
import type { StudioSubject, StudioTopic } from "./types";

interface FlashcardItem {
  id: number;
  topicId: number;
  topicTitle: string;
  classLevel: ClassLevel;
  scenarioPrompt: string;
  taskQuestion: string;
  hint: string;
  answerText: string;
  principle: string;
  examinerTip: string;
  difficulty: DifficultyLevel;
  isCustom: boolean;
  isBookmarked: boolean;
  isDue: boolean;
  progress: {
    easeFactor: number;
    intervalDays: number;
    repetitions: number;
    lastRating: CardRating | null;
    nextReviewAt: string;
  } | null;
}

interface FlashcardViewProps {
  subject: StudioSubject;
  activeTopic: StudioTopic;
  activeClass: ClassLevel;
}

export function FlashcardView({
  subject,
  activeTopic,
  activeClass,
}: FlashcardViewProps) {
  const { profile, refreshPreferences, showToast } = useApp();
  const dm = DEPARTMENT_META[subject.department];

  const [scope, setScope] = useState<"topic" | "class" | "all">("topic");
  const [filter, setFilter] = useState<"all" | "due" | "bookmarked">("all");
  const [cards, setCards] = useState<FlashcardItem[]>([]);
  const [loadedKey, setLoadedKey] = useState<string>("");
  const [index, setIndex] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [showHint, setShowHint] = useState(false);
  const [reviewedIds, setReviewedIds] = useState<Set<number>>(new Set());
  const [sessionDone, setSessionDone] = useState(false);
  const [showCreate, setShowCreate] = useState(false);

  // Create custom card state
  const [newScenario, setNewScenario] = useState("");
  const [newTask, setNewTask] = useState("");
  const [newHint, setNewHint] = useState("");
  const [newAnswer, setNewAnswer] = useState("");
  const [newPrinciple, setNewPrinciple] = useState("");
  const [newDiff, setNewDiff] = useState<DifficultyLevel>("moderate");
  const [creating, setCreating] = useState(false);

  const deckKey = `${subject.slug}:${scope}:${scope === "topic" ? activeTopic.id : activeClass}:${filter}`;
  const loading = loadedKey !== deckKey;

  useEffect(() => {
    let active = true;
    const params = new URLSearchParams();
    if (scope === "topic") {
      params.set("topicId", String(activeTopic.id));
    } else if (scope === "class") {
      params.set("subjectSlug", subject.slug);
      params.set("class", activeClass);
    } else {
      params.set("subjectSlug", subject.slug);
    }
    params.set("filter", filter);

    fetch(`/api/flashcards?${params.toString()}`, { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : { flashcards: [] }))
      .then((data) => {
        if (!active) return;
        setCards(data.flashcards ?? []);
        setIndex(0);
        setFlipped(false);
        setShowHint(false);
        setSessionDone(false);
        setReviewedIds(new Set());
        setLoadedKey(deckKey);
      })
      .catch(() => {
        if (active) setLoadedKey(deckKey);
      });

    return () => {
      active = false;
    };
  }, [activeClass, activeTopic.id, deckKey, filter, scope, subject.slug]);

  const current = cards[index] ?? null;

  const handleRate = useCallback(
    async (rating: CardRating) => {
      if (!current) return;
      try {
        const res = await fetch(`/api/flashcards/${current.id}/review`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ rating }),
        });
        if (res.ok) {
          const data = await res.json();
          const updatedProg = data.progress;
          setCards((prev) => {
            const next = prev.map((c) =>
              c.id === current.id
                ? {
                    ...c,
                    isDue: rating === "again",
                    progress: updatedProg,
                  }
                : c
            );
            // Re-queue card at end if rated "again"
            if (rating === "again" && next.length > 1) {
              const [item] = next.splice(index, 1);
              next.push(item);
            }
            return next;
          });

          setReviewedIds((prev) => new Set(prev).add(current.id));
          setFlipped(false);
          setShowHint(false);

          const label =
            rating === "again"
              ? "Re-queued for 10m review"
              : `Next review in ${updatedProg.intervalDays} day${updatedProg.intervalDays === 1 ? "" : "s"}`;
          showToast(label, rating === "again" ? "warn" : "success");

          if (rating !== "again") {
            if (index + 1 < cards.length) {
              setIndex((i) => i + 1);
            } else {
              setSessionDone(true);
            }
          }
          void refreshPreferences();
        }
      } catch {
        showToast("Could not save card review.", "warn");
      }
    },
    [cards.length, current, index, refreshPreferences, showToast]
  );

  // Keyboard controls: Space = flip, 1-4 = rate when flipped, arrows = prev/next
  useEffect(() => {
    if (showCreate) return;
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if (!current || sessionDone) return;

      if (e.code === "Space") {
        e.preventDefault();
        setFlipped((v) => !v);
      } else if (e.key === "ArrowRight") {
        setFlipped(false);
        setShowHint(false);
        setIndex((i) => Math.min(cards.length - 1, i + 1));
      } else if (e.key === "ArrowLeft") {
        setFlipped(false);
        setShowHint(false);
        setIndex((i) => Math.max(0, i - 1));
      } else if (e.key.toLowerCase() === "h" && profile.showHints) {
        setShowHint((v) => !v);
      } else if (flipped && e.key === "1") {
        void handleRate("again");
      } else if (flipped && e.key === "2") {
        void handleRate("hard");
      } else if (flipped && e.key === "3") {
        void handleRate("good");
      } else if (flipped && e.key === "4") {
        void handleRate("easy");
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [cards.length, current, flipped, handleRate, profile.showHints, sessionDone, showCreate]);

  const handleShuffle = () => {
    if (cards.length < 2) return;
    const copy = [...cards];
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    setCards(copy);
    setIndex(0);
    setFlipped(false);
    setShowHint(false);
    setSessionDone(false);
    showToast("Deck shuffled");
  };

  const handleToggleBookmark = async () => {
    if (!current) return;
    const res = await fetch("/api/bookmarks", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ itemType: "flashcard", itemId: current.id }),
    });
    if (res.ok) {
      const data = await res.json();
      setCards((prev) =>
        prev.map((c) =>
          c.id === current.id ? { ...c, isBookmarked: Boolean(data.isBookmarked) } : c
        )
      );
      showToast(
        data.isBookmarked ? "Flashcard starred" : "Removed from starred cards",
        "success"
      );
      void refreshPreferences();
    }
  };

  const handleReadCard = () => {
    if (!current || typeof window === "undefined" || !("speechSynthesis" in window)) {
      showToast("Speech playback unavailable.", "warn");
      return;
    }
    window.speechSynthesis.cancel();
    const text = flipped
      ? `Model answer: ${current.answerText}. Principle: ${current.principle}`
      : `Scenario: ${current.scenarioPrompt}. Task: ${current.taskQuestion}`;
    const u = new SpeechSynthesisUtterance(text);
    u.rate = 0.96;
    window.speechSynthesis.speak(u);
  };

  const handleCreateCard = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreating(true);
    try {
      const res = await fetch("/api/flashcards", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          topicId: activeTopic.id,
          scenarioPrompt: newScenario,
          taskQuestion: newTask,
          hint: newHint || "Connect scenario evidence to the underlying principle.",
          answerText: newAnswer,
          principle: newPrinciple,
          difficulty: newDiff,
        }),
      });
      if (res.ok) {
        const data = await res.json();
        setCards((prev) => [...prev, data.flashcard]);
        setIndex(cards.length);
        setSessionDone(false);
        setFlipped(false);
        setShowCreate(false);
        setNewScenario("");
        setNewTask("");
        setNewHint("");
        setNewAnswer("");
        setNewPrinciple("");
        showToast("Custom scenario flashcard saved!", "success");
      } else {
        const err = await res.json();
        showToast(err.error ?? "Please fill all fields properly.", "warn");
      }
    } finally {
      setCreating(false);
    }
  };

  const handleDeleteCustom = async () => {
    if (!current || !current.isCustom) return;
    const res = await fetch(`/api/flashcards/${current.id}`, { method: "DELETE" });
    if (res.ok) {
      setCards((prev) => {
        const next = prev.filter((c) => c.id !== current.id);
        setIndex((i) => Math.max(0, Math.min(i, next.length - 1)));
        return next;
      });
      setFlipped(false);
      showToast("Custom flashcard deleted");
    }
  };

  return (
    <div className="mx-auto max-w-3xl space-y-5 pb-10">
      {/* Deck Scope, Filter & Functional Icon Controls */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--surface)] px-3.5 py-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg bg-[var(--surface-subtle)] p-0.5 border border-[var(--border-hairline)]">
            {(
              [
                { id: "topic", label: "Topic" },
                { id: "class", label: activeClass },
                { id: "all", label: "All Subject" },
              ] as const
            ).map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => setScope(s.id)}
                className={cn(
                  "rounded-md px-2.5 py-1 text-xs font-medium transition cursor-pointer",
                  scope === s.id
                    ? "bg-[var(--surface)] text-[var(--ink-primary)] shadow-xs font-semibold"
                    : "text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
                )}
              >
                {s.label}
              </button>
            ))}
          </div>

          <div className="inline-flex rounded-lg bg-[var(--surface-subtle)] p-0.5 border border-[var(--border-hairline)]">
            {(
              [
                { id: "all", label: "All" },
                { id: "due", label: "Due" },
                { id: "bookmarked", label: "Starred" },
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setFilter(f.id)}
                className={cn(
                  "rounded-md px-2 py-1 text-[11px] font-medium transition cursor-pointer",
                  filter === f.id
                    ? "bg-[var(--surface)] text-teal-700 dark:text-teal-300 font-semibold"
                    : "text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
                )}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center gap-1">
          <IconButton
            size="sm"
            label="Shuffle Deck"
            disabled={cards.length < 2}
            onClick={handleShuffle}
          >
            <Shuffle className="h-4 w-4" />
          </IconButton>
          <IconButton
            size="sm"
            label="Restart Session"
            onClick={() => {
              setIndex(0);
              setFlipped(false);
              setShowHint(false);
              setSessionDone(false);
            }}
          >
            <RotateCcw className="h-4 w-4" />
          </IconButton>
          {profile.showHints && current && (
            <IconButton
              size="sm"
              label="Toggle Hint"
              shortcut="H"
              active={showHint}
              onClick={() => setShowHint((v) => !v)}
            >
              <Lightbulb className="h-4 w-4" />
            </IconButton>
          )}
          {current && (
            <>
              <IconButton size="sm" label="Read Card Aloud" onClick={handleReadCard}>
                <Volume2 className="h-4 w-4" />
              </IconButton>
              <IconButton
                size="sm"
                label={current.isBookmarked ? "Unstar Card" : "Star Card"}
                active={current.isBookmarked}
                onClick={() => void handleToggleBookmark()}
              >
                <Bookmark
                  className={cn("h-4 w-4", current.isBookmarked && "fill-current")}
                />
              </IconButton>
            </>
          )}
          {current?.isCustom && (
            <IconButton
              size="sm"
              label="Delete Custom Card"
              onClick={() => void handleDeleteCustom()}
              className="hover:text-rose-600"
            >
              <Trash2 className="h-4 w-4" />
            </IconButton>
          )}
          <button
            type="button"
            onClick={() => setShowCreate(true)}
            className="ml-1 inline-flex items-center gap-1 rounded-lg bg-teal-700 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-teal-600 cursor-pointer dark:bg-teal-500 dark:text-slate-950"
          >
            <Plus className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Add Card</span>
          </button>
        </div>
      </div>

      {/* Progress Line */}
      {!loading && cards.length > 0 && (
        <div className="flex items-center justify-between gap-3 text-xs text-[var(--ink-muted)]">
          <span className="font-mono">
            Card {Math.min(index + 1, cards.length)} / {cards.length}
          </span>
          <div className="flex-1 h-1.5 rounded-full bg-[var(--border-hairline)] overflow-hidden">
            <div
              className={cn("h-full rounded-full transition-all duration-300", dm.barClass)}
              style={{
                width: `${Math.round(((index + (sessionDone ? 1 : 0)) / cards.length) * 100)}%`,
              }}
            />
          </div>
          <span className="font-mono">{reviewedIds.size} rated</span>
        </div>
      )}

      {loading ? (
        <div className="h-80 rounded-2xl border border-[var(--border-hairline)] bg-[var(--surface)] animate-pulse" />
      ) : cards.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[var(--border-hairline)] bg-[var(--surface)] py-14 px-6 text-center space-y-3">
          <p className="text-sm font-semibold text-[var(--ink-primary)]">
            {filter === "due"
              ? "All caught up! No scenario cards due in this view."
              : filter === "bookmarked"
                ? "No starred scenario cards in this view yet."
                : "No flashcards found."}
          </p>
          <button
            type="button"
            onClick={() => setFilter("all")}
            className="rounded-lg bg-teal-700 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-teal-600 cursor-pointer"
          >
            View All Cards
          </button>
        </div>
      ) : sessionDone ? (
        <div className="rounded-2xl border border-emerald-300/80 bg-emerald-50/70 dark:border-emerald-800/60 dark:bg-emerald-950/25 py-12 px-6 text-center space-y-4">
          <CheckCircle2 className="mx-auto h-10 w-10 text-emerald-600 dark:text-emerald-400" />
          <div className="space-y-1">
            <h2 className="text-lg font-bold text-[var(--ink-primary)]">
              Deck Session Complete!
            </h2>
            <p className="text-xs sm:text-sm text-[var(--ink-secondary)]">
              You rated {reviewedIds.size} scenario card{reviewedIds.size === 1 ? "" : "s"}. Next review dates have been scheduled automatically via SM-2 spaced repetition.
            </p>
          </div>
          <div className="flex justify-center gap-2.5">
            <button
              type="button"
              onClick={() => {
                setIndex(0);
                setFlipped(false);
                setSessionDone(false);
              }}
              className="rounded-xl bg-teal-700 px-4 py-2 text-xs font-medium text-white hover:bg-teal-600 cursor-pointer"
            >
              Review Deck Again
            </button>
            <button
              type="button"
              onClick={() => setScope("class")}
              className="rounded-xl border border-[var(--border-hairline)] bg-[var(--surface)] px-4 py-2 text-xs font-medium text-[var(--ink-primary)] hover:bg-[var(--surface-subtle)] cursor-pointer"
            >
              Expand to Whole {activeClass}
            </button>
          </div>
        </div>
      ) : (
        current && (
          <>
            {/* 3D Interactive Scenario Flip Card */}
            <div className="flip-scene">
              <div
                role="button"
                tabIndex={0}
                onClick={() => setFlipped((v) => !v)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") setFlipped((v) => !v);
                }}
                aria-label="Flip scenario flashcard"
                className={cn(
                  "flip-card min-h-[340px] cursor-pointer select-none",
                  flipped && "is-flipped"
                )}
              >
                {/* FRONT: Scenario Vignette + Task */}
                <div
                  className={cn(
                    "flip-face absolute inset-0 flex flex-col justify-between rounded-2xl border border-[var(--border-hairline)] border-t-4 bg-[var(--surface)] p-6 sm:p-8 shadow-sm",
                    subject.department === "sciences"
                      ? "border-t-teal-600 dark:border-t-teal-400"
                      : subject.department === "humanities"
                        ? "border-t-amber-600 dark:border-t-amber-400"
                        : subject.department === "languages"
                          ? "border-t-indigo-600 dark:border-t-indigo-400"
                          : "border-t-rose-600 dark:border-t-rose-400"
                  )}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs">
                      <span
                        className={cn(
                          "rounded-full border px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider",
                          dm.badgeClass
                        )}
                      >
                        Scenario Prompt
                      </span>
                      <span className="font-mono text-[11px] text-[var(--ink-muted)] truncate max-w-[200px]">
                        {current.classLevel} · {current.topicTitle}
                      </span>
                    </div>
                    <span className="rounded-md bg-[var(--surface-subtle)] px-2 py-0.5 text-[10px] font-medium capitalize text-[var(--ink-muted)]">
                      {current.isCustom ? "Custom" : current.difficulty}
                    </span>
                  </div>

                  <div className="my-auto py-4 space-y-4">
                    <p className="font-serif text-base sm:text-lg leading-relaxed text-[var(--ink-primary)]">
                      {current.scenarioPrompt}
                    </p>
                    <p className="text-sm sm:text-base font-semibold text-teal-800 dark:text-teal-300">
                      Task: {current.taskQuestion}
                    </p>
                    {showHint && (
                      <div
                        onClick={(e) => e.stopPropagation()}
                        className="rounded-lg border border-amber-200 bg-amber-50/80 px-3.5 py-2 text-xs text-amber-900 dark:border-amber-800/60 dark:bg-amber-950/30 dark:text-amber-200"
                      >
                        <span className="font-semibold">Hint: </span>
                        {current.hint}
                      </div>
                    )}
                  </div>

                  <div className="flex items-center justify-between text-[11px] text-[var(--ink-muted)] border-t border-[var(--border-hairline)]/80 pt-3">
                    <span>
                      {current.progress?.intervalDays
                        ? `Current interval: ${current.progress.intervalDays}d`
                        : "New scenario card"}
                    </span>
                    <span className="font-mono">Click or press Space to reveal answer</span>
                  </div>
                </div>

                {/* BACK: Model Application Answer + Principle + Examiner Tip */}
                <div className="flip-face flip-face-back absolute inset-0 flex flex-col justify-between rounded-2xl border border-emerald-500/40 border-t-4 border-t-emerald-600 dark:border-t-emerald-400 bg-[var(--surface)] p-6 sm:p-8 shadow-sm overflow-y-auto">
                  <div className="flex items-center justify-between gap-2">
                    <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300">
                      Model UNEB Application
                    </span>
                    <span className="font-mono text-[11px] text-[var(--ink-muted)]">
                      {subject.code} · {current.classLevel}
                    </span>
                  </div>

                  <div className="my-auto py-4 space-y-4">
                    <p className="font-serif text-base leading-relaxed text-[var(--ink-primary)]">
                      {current.answerText}
                    </p>
                    <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-subtle)] px-3.5 py-2.5">
                      <p className="text-[10px] font-semibold uppercase tracking-wider text-[var(--ink-muted)]">
                        Underlying Principle / Rule
                      </p>
                      <p className="mt-0.5 font-mono text-xs text-[var(--ink-primary)]">
                        {current.principle}
                      </p>
                    </div>
                    <p className="text-xs text-teal-800 dark:text-teal-300">
                      <span className="font-semibold">Examiner Tip: </span>
                      {current.examinerTip}
                    </p>
                  </div>

                  <div className="text-center text-[11px] text-[var(--ink-muted)] border-t border-[var(--border-hairline)]/80 pt-3">
                    Rate your recall below (or press keys 1–4)
                  </div>
                </div>
              </div>
            </div>

            {/* Navigation & SM-2 Spaced Repetition Rating Bar */}
            {!flipped ? (
              <div className="flex items-center justify-between gap-3">
                <button
                  type="button"
                  disabled={index === 0}
                  onClick={() => {
                    setIndex((i) => Math.max(0, i - 1));
                    setShowHint(false);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--surface)] px-3.5 py-2.5 text-xs font-medium text-[var(--ink-secondary)] disabled:opacity-40 cursor-pointer"
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  Prev
                </button>
                <button
                  type="button"
                  onClick={() => setFlipped(true)}
                  className="flex-1 max-w-xs rounded-xl bg-teal-700 py-2.5 text-sm font-semibold text-white hover:bg-teal-600 transition cursor-pointer dark:bg-teal-500 dark:text-slate-950"
                >
                  Show Model Answer (Space)
                </button>
                <button
                  type="button"
                  disabled={index >= cards.length - 1}
                  onClick={() => {
                    setIndex((i) => Math.min(cards.length - 1, i + 1));
                    setShowHint(false);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--surface)] px-3.5 py-2.5 text-xs font-medium text-[var(--ink-secondary)] disabled:opacity-40 cursor-pointer"
                >
                  Next
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                {(
                  [
                    {
                      id: "again",
                      key: "1",
                      label: "Again",
                      sub: "10 min",
                      cls: "border-rose-300 bg-rose-50 text-rose-800 hover:bg-rose-100 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-200",
                    },
                    {
                      id: "hard",
                      key: "2",
                      label: "Hard",
                      sub: "1 day",
                      cls: "border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200",
                    },
                    {
                      id: "good",
                      key: "3",
                      label: "Good",
                      sub: "1–4 days",
                      cls: "border-teal-300 bg-teal-50 text-teal-800 hover:bg-teal-100 dark:border-teal-800 dark:bg-teal-950/40 dark:text-teal-200",
                    },
                    {
                      id: "easy",
                      key: "4",
                      label: "Easy",
                      sub: "4+ days",
                      cls: "border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200",
                    },
                  ] as const
                ).map((btn) => (
                  <button
                    key={btn.id}
                    type="button"
                    onClick={() => void handleRate(btn.id)}
                    className={cn(
                      "flex flex-col items-center rounded-xl border py-2.5 px-3 transition cursor-pointer",
                      btn.cls
                    )}
                  >
                    <span className="text-xs font-bold">
                      {btn.label}{" "}
                      <span className="font-mono text-[10px] opacity-70">
                        [{btn.key}]
                      </span>
                    </span>
                    <span className="text-[10px] opacity-80">{btn.sub}</span>
                  </button>
                ))}
              </div>
            )}
          </>
        )
      )}

      {/* Add Custom Scenario Flashcard Modal */}
      {showCreate && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 backdrop-blur-[2px] p-4"
          onClick={() => setShowCreate(false)}
        >
          <form
            onSubmit={(e) => void handleCreateCard(e)}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg rounded-2xl border border-[var(--border-hairline)] bg-[var(--surface)] p-5 shadow-2xl space-y-3.5"
          >
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-[var(--ink-primary)]">
                  Create Custom Scenario Card
                </h3>
                <p className="text-[11px] text-[var(--ink-muted)]">
                  Topic: {activeTopic.title} ({activeTopic.classLevel})
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowCreate(false)}
                className="rounded-lg p-1 text-[var(--ink-muted)] hover:bg-[var(--surface-subtle)] cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-1">
              <label className="text-xs font-medium text-[var(--ink-secondary)]">
                Real-World Scenario Prompt
              </label>
              <textarea
                required
                minLength={10}
                rows={2}
                value={newScenario}
                onChange={(e) => setNewScenario(e.target.value)}
                placeholder="e.g. A farmer in Mbale notices water pooling on compacted soil after heavy rain..."
                className="w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-subtle)] p-2.5 text-xs text-[var(--ink-primary)] focus:outline-none focus:ring-2 focus:ring-teal-500/40"
              />
            </div>

            <div className="space-y-1">
              <label className="text-xs font-medium text-[var(--ink-secondary)]">
                Task Question (UNEB Command Verb)
              </label>
              <input
                type="text"
                required
                minLength={5}
                value={newTask}
                onChange={(e) => setNewTask(e.target.value)}
                placeholder="e.g. Explain the cause and recommend two practical measures."
                className="w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-subtle)] px-3 py-2 text-xs text-[var(--ink-primary)] focus:outline-none focus:ring-2 focus:ring-teal-500/40"
              />
            </div>

            <div className="space-y-1">
              <label className="text-xs font-medium text-[var(--ink-secondary)]">
                Model Application Answer
              </label>
              <textarea
                required
                minLength={10}
                rows={3}
                value={newAnswer}
                onChange={(e) => setNewAnswer(e.target.value)}
                placeholder="Write the structured UNEB Score 3 response..."
                className="w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-subtle)] p-2.5 text-xs text-[var(--ink-primary)] focus:outline-none focus:ring-2 focus:ring-teal-500/40"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div className="space-y-1">
                <label className="text-xs font-medium text-[var(--ink-secondary)]">
                  Core Principle / Formula
                </label>
                <input
                  type="text"
                  required
                  minLength={3}
                  value={newPrinciple}
                  onChange={(e) => setNewPrinciple(e.target.value)}
                  placeholder="e.g. V = IR or Osmosis gradient"
                  className="w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-subtle)] px-3 py-1.5 text-xs text-[var(--ink-primary)] focus:outline-none"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium text-[var(--ink-secondary)]">
                  Difficulty Level
                </label>
                <select
                  value={newDiff}
                  onChange={(e) => setNewDiff(e.target.value as DifficultyLevel)}
                  className="w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-subtle)] px-3 py-1.5 text-xs text-[var(--ink-primary)] focus:outline-none"
                >
                  <option value="basic">Basic (1)</option>
                  <option value="moderate">Moderate (2)</option>
                  <option value="outstanding">Outstanding (3)</option>
                </select>
              </div>
            </div>

            <div className="space-y-1">
              <label className="text-xs font-medium text-[var(--ink-secondary)]">
                Optional Hint
              </label>
              <input
                type="text"
                value={newHint}
                onChange={(e) => setNewHint(e.target.value)}
                placeholder="Brief clue before flipping..."
                className="w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-subtle)] px-3 py-1.5 text-xs text-[var(--ink-primary)] focus:outline-none"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowCreate(false)}
                className="rounded-lg border border-[var(--border-hairline)] px-3.5 py-2 text-xs font-medium text-[var(--ink-secondary)] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={creating}
                className="rounded-lg bg-teal-700 px-4 py-2 text-xs font-medium text-white hover:bg-teal-600 disabled:opacity-50 cursor-pointer"
              >
                {creating ? "Saving…" : "Save Scenario Card"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
