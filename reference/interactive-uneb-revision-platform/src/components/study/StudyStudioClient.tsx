"use client";

import { useCallback, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  Bookmark,
  BookOpen,
  Layers,
  Maximize2,
  Minimize2,
  PanelLeft,
  PanelLeftClose,
  Search,
  Sparkles,
  Star,
  StickyNote,
  X,
} from "lucide-react";
import type { ClassLevel } from "@/db/schema";
import { useApp } from "@/components/AppProvider";
import { AppShell } from "@/components/AppShell";
import { IconButton, SubjectIcon } from "@/components/SubjectIcon";
import { DEPARTMENT_META } from "@/lib/constants";
import { cn } from "@/lib/utils";
import type { StudioSubject, StudioTopic, StudyMode } from "./types";
import { SummaryView } from "./SummaryView";
import { QuizView } from "./QuizView";
import { FlashcardView } from "./FlashcardView";

interface StudyStudioClientProps {
  subject: StudioSubject;
  initialTopics: StudioTopic[];
  initialClass: ClassLevel;
  initialTopicId: number;
  initialMode: StudyMode;
  initialAttemptId: number | null;
}

export function StudyStudioClient({
  subject,
  initialTopics,
  initialClass,
  initialTopicId,
  initialMode,
  initialAttemptId,
}: StudyStudioClientProps) {
  const router = useRouter();
  const {
    profile,
    focusMode,
    setFocusMode,
    setDrawer,
    togglePinSubject,
    updatePreferences,
  } = useApp();
  const dm = DEPARTMENT_META[subject.department];

  const [topics, setTopics] = useState<StudioTopic[]>(initialTopics);
  const [activeClass, setActiveClass] = useState<ClassLevel>(initialClass);
  const [activeTopicId, setActiveTopicId] = useState<number>(initialTopicId);
  const [mode, setMode] = useState<StudyMode>(initialMode);
  const [drawerOpen, setDrawerOpen] = useState(true);
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [topicFilter, setTopicFilter] = useState("");
  const [showAllClassesInList, setShowAllClassesInList] = useState(true);

  const activeTopic = useMemo(
    () => topics.find((t) => t.id === activeTopicId) ?? topics[0],
    [activeTopicId, topics]
  );

  const syncUrl = useCallback(
    (nextClass: ClassLevel, nextTopicSlug: string, nextMode: StudyMode) => {
      const params = new URLSearchParams();
      params.set("class", nextClass);
      params.set("topic", nextTopicSlug);
      params.set("mode", nextMode);
      window.history.replaceState(
        null,
        "",
        `/study/${subject.slug}?${params.toString()}`
      );
    },
    [subject.slug]
  );

  const handleSelectTopic = useCallback(
    (t: StudioTopic) => {
      setActiveTopicId(t.id);
      setActiveClass(t.classLevel);
      setMobileDrawerOpen(false);
      syncUrl(t.classLevel, t.slug, mode);
      void updatePreferences({
        lastSubjectSlug: subject.slug,
        lastTopicId: t.id,
        lastMode: mode,
      });
    },
    [mode, subject.slug, syncUrl, updatePreferences]
  );

  const handleModeChange = useCallback(
    (nextMode: StudyMode) => {
      setMode(nextMode);
      if (activeTopic) {
        syncUrl(activeClass, activeTopic.slug, nextMode);
        void updatePreferences({
          lastSubjectSlug: subject.slug,
          lastTopicId: activeTopic.id,
          lastMode: nextMode,
        });
      }
    },
    [activeClass, activeTopic, subject.slug, syncUrl, updatePreferences]
  );

  const handleClassSwitch = (cls: ClassLevel) => {
    setActiveClass(cls);
    const firstInClass = topics.find((t) => t.classLevel === cls);
    if (firstInClass) {
      setActiveTopicId(firstInClass.id);
      syncUrl(cls, firstInClass.slug, mode);
    }
  };

  const handleTopicMetaChange = useCallback(
    (
      topicId: number,
      patch: Partial<
        Pick<StudioTopic, "status" | "isBookmarked" | "hasNote" | "bestScore">
      >
    ) => {
      setTopics((prev) =>
        prev.map((t) => (t.id === topicId ? { ...t, ...patch } : t))
      );
    },
    []
  );

  const refreshTopics = useCallback(async () => {
    try {
      const res = await fetch(`/api/subjects/${subject.slug}/topics`, {
        cache: "no-store",
      });
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data.topics)) {
          setTopics(data.topics);
        }
      }
    } catch {
      // ignore
    }
  }, [subject.slug]);

  const filteredGroupedTopics = useMemo(() => {
    const q = topicFilter.trim().toLowerCase();
    const groups: Array<{ cls: ClassLevel; items: StudioTopic[] }> = [];
    for (const cls of subject.classes) {
      if (!showAllClassesInList && cls !== activeClass) continue;
      const items = topics.filter(
        (t) =>
          t.classLevel === cls &&
          (!q ||
            t.title.toLowerCase().includes(q) ||
            t.contextLocation.toLowerCase().includes(q))
      );
      if (items.length > 0) {
        groups.push({ cls, items });
      }
    }
    return groups;
  }, [activeClass, showAllClassesInList, subject.classes, topicFilter, topics]);

  const activeIdx = topics.findIndex((t) => t.id === activeTopic?.id);
  const prevTopic = activeIdx > 0 ? topics[activeIdx - 1] : null;
  const nextTopic =
    activeIdx >= 0 && activeIdx < topics.length - 1
      ? topics[activeIdx + 1]
      : null;

  const isPinned = profile.pinnedSubjectSlugs.includes(subject.slug);
  const masteredCount = topics.filter((t) => t.status === "mastered").length;

  const topicListContent = (
    <div className="flex h-full flex-col">
      <div className="p-3 border-b border-[var(--border-hairline)] space-y-2.5">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--ink-muted)]">
            Syllabus ({masteredCount}/{topics.length} mastered)
          </span>
          <button
            type="button"
            onClick={() => setShowAllClassesInList((v) => !v)}
            className="text-[10px] font-mono font-medium text-teal-700 dark:text-teal-300 hover:underline cursor-pointer"
          >
            {showAllClassesInList ? `${activeClass} only` : "All classes"}
          </button>
        </div>

        <div className="relative">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[var(--ink-muted)]" />
          <input
            type="text"
            value={topicFilter}
            onChange={(e) => setTopicFilter(e.target.value)}
            placeholder="Filter topics…"
            aria-label="Filter syllabus topics"
            className="w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-subtle)] pl-8 pr-2.5 py-1.5 text-xs text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] focus:outline-none focus:ring-2 focus:ring-teal-500/40"
          />
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-2.5 space-y-4">
        {filteredGroupedTopics.length === 0 ? (
          <p className="text-xs text-[var(--ink-muted)] text-center py-6">
            No topics match &ldquo;{topicFilter}&rdquo;.
          </p>
        ) : (
          filteredGroupedTopics.map(({ cls, items }) => (
            <div key={cls} className="space-y-1">
              <div className="flex items-center justify-between px-2 pb-0.5">
                <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-[var(--ink-muted)]">
                  {cls} · {items.length} topic{items.length === 1 ? "" : "s"}
                </span>
              </div>
              {items.map((t) => {
                const isActive = t.id === activeTopic?.id;
                const dotColor =
                  t.status === "mastered"
                    ? "bg-emerald-500"
                    : t.status === "in_progress"
                      ? "bg-amber-500"
                      : "bg-slate-300 dark:bg-slate-600";
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => handleSelectTopic(t)}
                    className={cn(
                      "group flex w-full items-start gap-2 rounded-lg px-2.5 py-2 text-left transition cursor-pointer",
                      isActive
                        ? "bg-teal-600/10 text-[var(--ink-primary)] ring-1 ring-teal-600/25 dark:bg-teal-400/12 dark:ring-teal-400/30"
                        : "text-[var(--ink-secondary)] hover:bg-[var(--surface-subtle)] hover:text-[var(--ink-primary)]"
                    )}
                  >
                    <span
                      title={
                        t.status === "mastered"
                          ? "Mastered"
                          : t.status === "in_progress"
                            ? "In progress"
                            : "Not started"
                      }
                      className={cn(
                        "mt-1.5 h-2 w-2 shrink-0 rounded-full",
                        dotColor
                      )}
                    />
                    <span className="min-w-0 flex-1">
                      <span
                        className={cn(
                          "block text-xs leading-snug",
                          isActive && "font-semibold"
                        )}
                      >
                        {t.title}
                      </span>
                      <span className="mt-0.5 flex items-center gap-1.5 font-mono text-[10px] text-[var(--ink-muted)]">
                        <span>T{t.term}</span>
                        <span>·</span>
                        <span className="truncate">{t.contextLocation}</span>
                      </span>
                    </span>
                    <span className="flex items-center gap-0.5 shrink-0 mt-0.5">
                      {t.hasNote && (
                        <StickyNote className="h-3 w-3 text-teal-600 dark:text-teal-400" />
                      )}
                      {t.isBookmarked && (
                        <Bookmark className="h-3 w-3 text-amber-500 fill-amber-400" />
                      )}
                    </span>
                  </button>
                );
              })}
            </div>
          ))
        )}
      </div>
    </div>
  );

  return (
    <AppShell
      activeSubjectSlug={subject.slug}
      activeMode={mode}
      onModeChange={handleModeChange}
    >
      {/* Minimal 56px Studio Top Bar */}
      {!focusMode && (
        <header className="no-print sticky top-0 z-20 flex h-14 items-center justify-between gap-2 border-b border-[var(--border-hairline)] bg-[var(--surface)]/95 backdrop-blur-md px-3 sm:px-4">
          <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
            <Link
              href="/"
              title="Back to Subjects Hub"
              aria-label="Back to Subjects Hub"
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[var(--ink-secondary)] hover:bg-[var(--surface-subtle)] hover:text-[var(--ink-primary)] transition"
            >
              <ArrowLeft className="h-4 w-4" />
            </Link>

            <IconButton
              size="sm"
              label={drawerOpen ? "Hide Topic List" : "Show Topic List"}
              onClick={() => {
                if (typeof window !== "undefined" && window.innerWidth < 1024) {
                  setMobileDrawerOpen(true);
                } else {
                  setDrawerOpen((v) => !v);
                }
              }}
            >
              {drawerOpen ? (
                <PanelLeftClose className="h-4 w-4" />
              ) : (
                <PanelLeft className="h-4 w-4" />
              )}
            </IconButton>

            <span
              className={cn(
                "hidden sm:flex h-8 w-8 shrink-0 items-center justify-center rounded-lg",
                dm.iconBgClass
              )}
            >
              <SubjectIcon name={subject.iconName} className="h-4 w-4" />
            </span>

            <div className="min-w-0 flex items-center gap-1.5">
              <span className="text-xs sm:text-sm font-bold text-[var(--ink-primary)] truncate">
                {subject.name}
              </span>
              <span className="hidden md:inline font-mono text-[11px] text-[var(--ink-muted)] shrink-0">
                ({subject.code})
              </span>
            </div>

            <select
              aria-label="Select Class Level"
              value={activeClass}
              onChange={(e) => handleClassSwitch(e.target.value as ClassLevel)}
              className="ml-1 rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-subtle)] px-2 py-1 font-mono text-xs font-semibold text-[var(--ink-primary)] focus:outline-none cursor-pointer shrink-0"
            >
              {subject.classes.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>

          {/* Segmented 3-in-1 Study Mode Switcher */}
          <nav
            aria-label="Study mode"
            className="flex items-center gap-0.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-subtle)] p-0.5 shrink-0"
          >
            {(
              [
                { id: "summary", label: "Summaries", icon: BookOpen },
                { id: "quiz", label: "Quiz Gen", icon: Sparkles },
                { id: "flashcards", label: "Flashcards", icon: Layers },
              ] as const
            ).map((tab) => {
              const Icon = tab.icon;
              const active = mode === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => handleModeChange(tab.id)}
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-lg px-2.5 sm:px-3 py-1.5 text-xs font-medium transition cursor-pointer whitespace-nowrap",
                    active
                      ? "bg-[var(--surface)] text-teal-700 shadow-xs font-semibold dark:text-teal-300"
                      : "text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
                  )}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">{tab.label}</span>
                </button>
              );
            })}
          </nav>

          {/* Right Utility Icons */}
          <div className="flex items-center gap-1 shrink-0">
            <IconButton
              size="sm"
              label={isPinned ? "Unpin Subject" : "Pin Subject to My Subjects"}
              active={isPinned}
              onClick={() => void togglePinSubject(subject.slug, subject.name)}
            >
              <Star
                className={cn(
                  "h-4 w-4",
                  isPinned && "fill-amber-400 text-amber-500"
                )}
              />
            </IconButton>
            <IconButton
              size="sm"
              label="Quick Search"
              shortcut="⌘K"
              onClick={() => setDrawer("search")}
              className="hidden sm:inline-flex"
            >
              <Search className="h-4 w-4" />
            </IconButton>
            <IconButton
              size="sm"
              label={focusMode ? "Exit Focus Mode" : "Focus Mode"}
              onClick={() => setFocusMode(!focusMode)}
              className="hidden sm:inline-flex"
            >
              {focusMode ? (
                <Minimize2 className="h-4 w-4" />
              ) : (
                <Maximize2 className="h-4 w-4" />
              )}
            </IconButton>
          </div>
        </header>
      )}

      {/* Workspace Body: Collapsible Topic Sidebar + Central Scenario Canvas */}
      <div className="flex flex-1 min-h-0">
        {!focusMode && drawerOpen && (
          <aside className="no-print hidden lg:flex w-68 shrink-0 flex-col border-r border-[var(--border-hairline)] bg-[var(--surface)] h-[calc(100vh-3.5rem)] sticky top-14">
            {topicListContent}
          </aside>
        )}

        {/* Mobile/Tablet Slide-over Topic Drawer */}
        {mobileDrawerOpen && (
          <div
            className="no-print lg:hidden fixed inset-0 z-40 flex bg-slate-950/45 backdrop-blur-[2px]"
            onClick={() => setMobileDrawerOpen(false)}
          >
            <div
              className="w-72 max-w-[85vw] h-full bg-[var(--surface)] border-r border-[var(--border-hairline)] flex flex-col shadow-xl"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between border-b border-[var(--border-hairline)] px-3.5 py-3">
                <span className="text-xs font-bold text-[var(--ink-primary)]">
                  {subject.name} Topics
                </span>
                <button
                  type="button"
                  onClick={() => setMobileDrawerOpen(false)}
                  aria-label="Close topic list"
                  className="rounded-lg p-1 text-[var(--ink-muted)] hover:bg-[var(--surface-subtle)] cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="flex-1 min-h-0">{topicListContent}</div>
            </div>
          </div>
        )}

        {/* Central Focused Revision Canvas */}
        <main className="flex-1 min-w-0 px-4 sm:px-6 lg:px-8 py-5">
          {!activeTopic ? (
            <div className="mx-auto max-w-lg rounded-2xl border border-[var(--border-hairline)] bg-[var(--surface)] p-8 text-center space-y-3">
              <p className="text-sm font-medium text-[var(--ink-primary)]">
                No syllabus topics loaded yet for {subject.name}.
              </p>
              <button
                type="button"
                onClick={() => router.push("/")}
                className="rounded-lg bg-teal-700 px-4 py-2 text-xs font-medium text-white cursor-pointer"
              >
                Back to Revision Hub
              </button>
            </div>
          ) : mode === "summary" ? (
            <SummaryView
              subject={subject}
              topic={activeTopic}
              prevTopic={prevTopic}
              nextTopic={nextTopic}
              onSelectTopic={handleSelectTopic}
              onSwitchMode={handleModeChange}
              onTopicMetaChange={handleTopicMetaChange}
            />
          ) : mode === "quiz" ? (
            <QuizView
              subject={subject}
              topics={topics}
              activeTopic={activeTopic}
              activeClass={activeClass}
              initialAttemptId={initialAttemptId}
              onSwitchMode={handleModeChange}
              onRefreshTopics={refreshTopics}
            />
          ) : (
            <FlashcardView
              subject={subject}
              activeTopic={activeTopic}
              activeClass={activeClass}
            />
          )}
        </main>
      </div>
    </AppShell>
  );
}
