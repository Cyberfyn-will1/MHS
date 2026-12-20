"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  BookOpen,
  Flame,
  GraduationCap,
  Layers,
  Moon,
  Search,
  SlidersHorizontal,
  Sparkles,
  Star,
  Sun,
  X,
} from "lucide-react";
import type { ClassLevel, Department, LevelGroup, PaperType } from "@/db/schema";
import {
  CLASS_LEVELS,
  COMBINATION_PRESETS,
  DEPARTMENT_META,
} from "@/lib/constants";
import { useApp } from "@/components/AppProvider";
import { AppShell } from "@/components/AppShell";
import { IconButton, SubjectIcon } from "@/components/SubjectIcon";
import { cn } from "@/lib/utils";

export interface HubSubjectItem {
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
  totalTopics: number;
  topicsByClass: Record<string, number>;
  masteredTotal: number;
  masteredByClass: Record<string, number>;
}

interface HubClientProps {
  initialSubjects: HubSubjectItem[];
  totalCatalogTopics: number;
}

export function HubClient({
  initialSubjects,
  totalCatalogTopics,
}: HubClientProps) {
  const router = useRouter();
  const {
    profile,
    continueItem,
    loaded,
    setDrawer,
    toggleTheme,
    togglePinSubject,
    updatePreferences,
    showToast,
  } = useApp();

  const [manualClass, setManualClass] = useState<ClassLevel | "ALL" | null>(null);
  const [selectedDept, setSelectedDept] = useState<Department | "all">("all");
  const [scopeMode, setScopeMode] = useState<"all" | "pinned">("all");
  const [filterText, setFilterText] = useState("");
  const [dismissSetup, setDismissSetup] = useState(false);

  const selectedClass: ClassLevel | "ALL" =
    manualClass ?? (loaded ? profile.preferredClass : "S3");

  const handleSelectClass = (cls: ClassLevel | "ALL") => {
    setManualClass(cls);
    if (cls !== "ALL") {
      void updatePreferences({ preferredClass: cls });
    }
  };

  const pinnedSet = useMemo(
    () => new Set(profile.pinnedSubjectSlugs),
    [profile.pinnedSubjectSlugs]
  );

  const filteredSubjects = useMemo(() => {
    const q = filterText.trim().toLowerCase();
    return initialSubjects.filter((s) => {
      if (selectedClass !== "ALL" && !s.classes.includes(selectedClass)) {
        return false;
      }
      if (selectedDept !== "all" && s.department !== selectedDept) {
        return false;
      }
      if (scopeMode === "pinned" && !pinnedSet.has(s.slug)) {
        return false;
      }
      if (q) {
        const hay = `${s.name} ${s.code} ${s.paperType} ${s.department}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [initialSubjects, selectedClass, selectedDept, scopeMode, pinnedSet, filterText]);

  const activeClassMeta =
    selectedClass !== "ALL"
      ? CLASS_LEVELS.find((c) => c.code === selectedClass)
      : null;

  const isCompact = profile.density === "compact";

  return (
    <AppShell>
      {/* Clean Minimal Top Bar */}
      <header className="sticky top-0 z-20 flex h-14 items-center justify-between gap-3 border-b border-[var(--border-hairline)] bg-[var(--canvas)]/90 backdrop-blur-md px-4 sm:px-6 lg:px-8">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="md:hidden flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-teal-700 text-white dark:bg-teal-500 dark:text-slate-950">
            <GraduationCap className="h-4 w-4" />
          </span>
          <div className="flex items-baseline gap-2 min-w-0">
            <span className="text-sm font-bold tracking-tight text-[var(--ink-primary)] whitespace-nowrap">
              UNEB Studio
            </span>
            <span className="hidden sm:inline text-xs text-[var(--ink-muted)] truncate">
              Scenario-Based Revision · S1–S6
            </span>
          </div>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setDrawer("search")}
            className="hidden sm:inline-flex items-center gap-2 rounded-lg border border-[var(--border-hairline)] bg-[var(--surface)] px-3 py-1.5 text-xs text-[var(--ink-muted)] hover:border-teal-600/40 hover:text-[var(--ink-primary)] transition cursor-pointer"
          >
            <Search className="h-3.5 w-3.5" />
            <span>Search topics or paper code</span>
            <kbd className="rounded bg-[var(--surface-subtle)] px-1.5 py-0.5 font-mono text-[10px]">
              ⌘K
            </kbd>
          </button>

          <button
            type="button"
            onClick={() => setDrawer("progress")}
            title="View compact revision snapshot"
            className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-hairline)] bg-[var(--surface)] px-2.5 py-1.5 text-xs font-medium text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] cursor-pointer"
          >
            <Flame className="h-3.5 w-3.5 text-amber-500" />
            <span className="font-mono">{profile.streakDays}d</span>
          </button>

          <IconButton
            size="sm"
            label={profile.theme === "dark" ? "Light Theme" : "Dark Theme"}
            onClick={toggleTheme}
            className="md:hidden"
          >
            {profile.theme === "dark" ? (
              <Sun className="h-4 w-4 text-amber-400" />
            ) : (
              <Moon className="h-4 w-4" />
            )}
          </IconButton>

          <button
            type="button"
            onClick={() => setDrawer("preferences")}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--surface)] px-2.5 py-1.5 text-xs font-medium text-[var(--ink-primary)] hover:bg-[var(--surface-subtle)] transition cursor-pointer whitespace-nowrap"
          >
            <SlidersHorizontal className="h-3.5 w-3.5 text-teal-600 dark:text-teal-400" />
            <span className="hidden sm:inline">{profile.displayName}</span>
            <span className="rounded bg-teal-600/12 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-teal-700 dark:bg-teal-400/15 dark:text-teal-300">
              {profile.preferredClass}
            </span>
          </button>
        </div>
      </header>

      <main className="mx-auto w-full max-w-6xl px-4 sm:px-6 lg:px-8 py-5 space-y-5">
        {/* Compact Editorial Header + Class Selector (keeps Subject Grid right above the fold) */}
        <section className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
          <div className="space-y-1">
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-[var(--ink-primary)]">
              {activeClassMeta
                ? `${activeClassMeta.subtitle} (${activeClassMeta.code}) Revision`
                : "All UNEB S1–S6 Subjects"}
            </h1>
            <p className="text-xs sm:text-sm text-[var(--ink-secondary)]">
              {initialSubjects.length} official UNEB subjects · {totalCatalogTopics}{" "}
              scenario-based syllabus topics across O-Level &amp; A-Level.
            </p>
          </div>

          {/* S1–S6 Segmented Class Selector */}
          <div className="flex flex-wrap items-center gap-1 rounded-xl border border-[var(--border-hairline)] bg-[var(--surface)] p-1 shadow-[0_1px_2px_rgba(0,0,0,0.03)]">
            <span className="hidden sm:inline px-2 text-[10px] font-semibold uppercase tracking-wider text-[var(--ink-muted)]">
              UCE
            </span>
            {(["S1", "S2", "S3", "S4"] as ClassLevel[]).map((cls) => (
              <button
                key={cls}
                type="button"
                onClick={() => handleSelectClass(cls)}
                className={cn(
                  "rounded-lg px-2.5 sm:px-3 py-1.5 font-mono text-xs font-semibold transition cursor-pointer",
                  selectedClass === cls
                    ? "bg-teal-700 text-white shadow-sm dark:bg-teal-500 dark:text-slate-950"
                    : "text-[var(--ink-secondary)] hover:bg-[var(--surface-subtle)] hover:text-[var(--ink-primary)]"
                )}
              >
                {cls}
              </button>
            ))}
            <span className="mx-0.5 h-5 w-px bg-[var(--border-hairline)]" />
            <span className="hidden sm:inline px-2 text-[10px] font-semibold uppercase tracking-wider text-[var(--ink-muted)]">
              UACE
            </span>
            {(["S5", "S6"] as ClassLevel[]).map((cls) => (
              <button
                key={cls}
                type="button"
                onClick={() => handleSelectClass(cls)}
                className={cn(
                  "rounded-lg px-2.5 sm:px-3 py-1.5 font-mono text-xs font-semibold transition cursor-pointer",
                  selectedClass === cls
                    ? "bg-indigo-700 text-white shadow-sm dark:bg-indigo-400 dark:text-slate-950"
                    : "text-[var(--ink-secondary)] hover:bg-[var(--surface-subtle)] hover:text-[var(--ink-primary)]"
                )}
              >
                {cls}
              </button>
            ))}
            <span className="mx-0.5 h-5 w-px bg-[var(--border-hairline)]" />
            <button
              type="button"
              onClick={() => handleSelectClass("ALL")}
              className={cn(
                "rounded-lg px-2.5 py-1.5 text-xs font-medium transition cursor-pointer",
                selectedClass === "ALL"
                  ? "bg-slate-900 text-white dark:bg-slate-200 dark:text-slate-950"
                  : "text-[var(--ink-muted)] hover:bg-[var(--surface-subtle)] hover:text-[var(--ink-primary)]"
              )}
            >
              All
            </button>
          </div>
        </section>

        {/* Subtle Single-Line Continue Revision Banner OR Quick Combination Strip */}
        {continueItem ? (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-teal-600/25 bg-teal-50/65 px-4 py-2.5 dark:border-teal-500/25 dark:bg-teal-950/30">
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-teal-700/12 text-teal-700 dark:bg-teal-400/20 dark:text-teal-300">
                <BookOpen className="h-3.5 w-3.5" />
              </span>
              <div className="min-w-0 text-xs">
                <span className="text-[var(--ink-muted)]">Continue revision: </span>
                <span className="font-semibold text-[var(--ink-primary)]">
                  {continueItem.subjectName} ({continueItem.classLevel})
                </span>
                <span className="text-[var(--ink-secondary)]">
                  {" "}
                  — {continueItem.topicTitle}
                </span>
              </div>
            </div>
            <Link
              href={`/study/${continueItem.subjectSlug}?class=${continueItem.classLevel}&topic=${continueItem.topicSlug}&mode=${continueItem.mode}`}
              className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-teal-600 transition shrink-0 dark:bg-teal-500 dark:text-slate-950"
            >
              Resume
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        ) : (
          !profile.onboardingDone &&
          !dismissSetup && (
            <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--surface)] px-4 py-2.5">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="font-medium text-[var(--ink-primary)]">
                  Quick preset:
                </span>
                {COMBINATION_PRESETS.slice(0, 5).map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => {
                      setManualClass(p.defaultClass);
                      setScopeMode("pinned");
                      void updatePreferences({
                        preferredClass: p.defaultClass,
                        pinnedSubjectSlugs: p.slugs,
                        onboardingDone: true,
                      });
                      showToast(`Pinned ${p.label}`, "success");
                    }}
                    className="rounded-md border border-[var(--border-hairline)] bg-[var(--surface-subtle)] px-2 py-1 text-[11px] font-medium text-[var(--ink-secondary)] hover:border-teal-600/50 hover:text-[var(--ink-primary)] transition cursor-pointer"
                  >
                    {p.id.toUpperCase()}
                  </button>
                ))}
              </div>
              <button
                type="button"
                aria-label="Dismiss quick presets"
                onClick={() => {
                  setDismissSetup(true);
                  void updatePreferences({ onboardingDone: true });
                }}
                className="rounded p-1 text-[var(--ink-muted)] hover:text-[var(--ink-primary)] cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )
        )}

        {/* Color-Coded Department Filter Strip + My Subjects Toggle + Filter Input */}
        <section className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setSelectedDept("all")}
              className={cn(
                "rounded-full border px-3 py-1 text-xs font-medium transition cursor-pointer",
                selectedDept === "all"
                  ? "border-slate-900 bg-slate-900 text-white dark:border-slate-200 dark:bg-slate-200 dark:text-slate-950"
                  : "border-[var(--border-hairline)] bg-[var(--surface)] text-[var(--ink-secondary)] hover:bg-[var(--surface-subtle)]"
              )}
            >
              All Areas
            </button>
            {(Object.keys(DEPARTMENT_META) as Department[]).map((dept) => {
              const dm = DEPARTMENT_META[dept];
              const active = selectedDept === dept;
              return (
                <button
                  key={dept}
                  type="button"
                  onClick={() => setSelectedDept(active ? "all" : dept)}
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition cursor-pointer",
                    active
                      ? dm.badgeClass
                      : "border-[var(--border-hairline)] bg-[var(--surface)] text-[var(--ink-secondary)] hover:bg-[var(--surface-subtle)]"
                  )}
                >
                  <span className={cn("h-2 w-2 rounded-full", dm.dotClass)} />
                  {dm.shortLabel}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-2">
            <div className="inline-flex rounded-lg border border-[var(--border-hairline)] bg-[var(--surface)] p-0.5">
              <button
                type="button"
                onClick={() => setScopeMode("all")}
                className={cn(
                  "rounded-md px-2.5 py-1 text-xs font-medium transition cursor-pointer",
                  scopeMode === "all"
                    ? "bg-[var(--surface-subtle)] text-[var(--ink-primary)] font-semibold"
                    : "text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
                )}
              >
                All UNEB
              </button>
              <button
                type="button"
                onClick={() => setScopeMode("pinned")}
                className={cn(
                  "inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium transition cursor-pointer",
                  scopeMode === "pinned"
                    ? "bg-[var(--surface-subtle)] text-[var(--ink-primary)] font-semibold"
                    : "text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
                )}
              >
                <Star className="h-3 w-3 text-amber-500 fill-amber-500" />
                My Subjects
              </button>
            </div>

            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[var(--ink-muted)]" />
              <input
                type="text"
                value={filterText}
                onChange={(e) => setFilterText(e.target.value)}
                placeholder="Filter subjects…"
                aria-label="Filter subjects"
                className="w-36 sm:w-44 rounded-lg border border-[var(--border-hairline)] bg-[var(--surface)] pl-8 pr-2.5 py-1.5 text-xs text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] focus:outline-none focus:ring-2 focus:ring-teal-500/40"
              />
            </div>
          </div>
        </section>

        {/* Subject Cards Grid */}
        {filteredSubjects.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-[var(--border-hairline)] bg-[var(--surface)] py-12 px-6 text-center space-y-3">
            <p className="text-sm font-semibold text-[var(--ink-primary)]">
              No subjects match your current filter.
            </p>
            <p className="text-xs text-[var(--ink-muted)] max-w-md mx-auto">
              {scopeMode === "pinned"
                ? `You have no pinned subjects in ${selectedClass === "ALL" ? "this category" : selectedClass}. Switch to "All UNEB" or star subjects to pin them.`
                : "Try clearing the filter text or selecting another class level."}
            </p>
            <button
              type="button"
              onClick={() => {
                setScopeMode("all");
                setSelectedDept("all");
                setFilterText("");
              }}
              className="rounded-lg bg-teal-700 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-teal-600 cursor-pointer"
            >
              Show All Subjects
            </button>
          </div>
        ) : (
          <section
            aria-label="UNEB Subject Cards"
            className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3.5"
          >
            {filteredSubjects.map((subj) => {
              const dm = DEPARTMENT_META[subj.department];
              const isPinned = pinnedSet.has(subj.slug);
              const classQuery =
                selectedClass !== "ALL" && subj.classes.includes(selectedClass)
                  ? `?class=${selectedClass}`
                  : "";
              const targetClass =
                selectedClass !== "ALL" && subj.classes.includes(selectedClass)
                  ? selectedClass
                  : subj.classes[0];

              const displayedTopics =
                selectedClass !== "ALL"
                  ? subj.topicsByClass[selectedClass] ?? 0
                  : subj.totalTopics;
              const displayedMastered =
                selectedClass !== "ALL"
                  ? subj.masteredByClass[selectedClass] ?? 0
                  : subj.masteredTotal;
              const pct =
                displayedTopics > 0
                  ? Math.round((displayedMastered / displayedTopics) * 100)
                  : 0;

              return (
                <article
                  key={subj.id}
                  onClick={() =>
                    router.push(`/study/${subj.slug}${classQuery}`)
                  }
                  className={cn(
                    "group relative flex flex-col justify-between rounded-xl border border-[var(--border-hairline)] border-l-[3px] bg-[var(--surface)] transition-all duration-150 hover:shadow-md hover:-translate-y-[1px] cursor-pointer",
                    dm.borderAccentClass,
                    isCompact ? "p-3 gap-2.5" : "p-4 gap-3"
                  )}
                >
                  {/* Top Row: Subject Icon + UNEB Paper Code + Pin Star */}
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className={cn(
                          "flex h-9 w-9 shrink-0 items-center justify-center rounded-lg transition-transform group-hover:scale-105",
                          dm.iconBgClass
                        )}
                      >
                        <SubjectIcon name={subj.iconName} className="h-[18px] w-[18px]" />
                      </span>
                      <div className="min-w-0">
                        <h2 className="text-sm font-semibold text-[var(--ink-primary)] leading-snug line-clamp-1 group-hover:text-teal-700 dark:group-hover:text-teal-300 transition-colors">
                          {subj.name}
                        </h2>
                        <div className="flex items-center gap-1.5 text-[11px] text-[var(--ink-muted)]">
                          <span className="font-mono font-medium text-[var(--ink-secondary)]">
                            {subj.code}
                          </span>
                          <span>·</span>
                          <span>{subj.paperType}</span>
                        </div>
                      </div>
                    </div>

                    <button
                      type="button"
                      aria-label={isPinned ? `Unpin ${subj.name}` : `Pin ${subj.name}`}
                      title={isPinned ? "Remove from My Subjects" : "Pin to My Subjects"}
                      onClick={(e) => {
                        e.stopPropagation();
                        void togglePinSubject(subj.slug, subj.name);
                      }}
                      className={cn(
                        "rounded-md p-1 transition cursor-pointer shrink-0",
                        isPinned
                          ? "text-amber-500 hover:bg-amber-50 dark:hover:bg-amber-950/40"
                          : "text-[var(--ink-muted)]/60 hover:text-amber-500 hover:bg-[var(--surface-subtle)]"
                      )}
                    >
                      <Star
                        className={cn("h-4 w-4", isPinned && "fill-amber-400")}
                      />
                    </button>
                  </div>

                  {/* Thin Progress Track */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-[11px] text-[var(--ink-muted)]">
                      <span>
                        {selectedClass !== "ALL"
                          ? `${displayedTopics} ${selectedClass} topic${displayedTopics === 1 ? "" : "s"}`
                          : `${subj.totalTopics} topics (${subj.levelGroup})`}
                      </span>
                      <span className="font-mono">
                        {displayedMastered}/{displayedTopics}
                      </span>
                    </div>
                    <div className="h-1 w-full rounded-full bg-[var(--surface-subtle)] overflow-hidden">
                      <div
                        className={cn("h-full rounded-full transition-all", dm.barClass)}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>

                  {/* 3 Direct Functional Launch Icons */}
                  <div
                    className="flex items-center justify-between border-t border-[var(--border-hairline)]/80 pt-2.5"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <span className="font-mono text-[10px] text-[var(--ink-muted)]">
                      {subj.classes[0]}–{subj.classes[subj.classes.length - 1]}
                    </span>
                    <div className="flex items-center gap-1">
                      <Link
                        href={`/study/${subj.slug}?class=${targetClass}&mode=summary`}
                        title="Open Scenario Summaries"
                        aria-label={`${subj.name} Scenario Summaries`}
                        className="inline-flex h-7 w-7 items-center justify-center rounded-md text-[var(--ink-secondary)] hover:bg-teal-50 hover:text-teal-700 dark:hover:bg-teal-950/50 dark:hover:text-teal-300 transition"
                      >
                        <BookOpen className="h-3.5 w-3.5" />
                      </Link>
                      <Link
                        href={`/study/${subj.slug}?class=${targetClass}&mode=quiz`}
                        title="Launch Scenario Quiz Generator"
                        aria-label={`${subj.name} Scenario Quiz Generator`}
                        className="inline-flex h-7 w-7 items-center justify-center rounded-md text-[var(--ink-secondary)] hover:bg-amber-50 hover:text-amber-700 dark:hover:bg-amber-950/50 dark:hover:text-amber-300 transition"
                      >
                        <Sparkles className="h-3.5 w-3.5" />
                      </Link>
                      <Link
                        href={`/study/${subj.slug}?class=${targetClass}&mode=flashcards`}
                        title="Practice Scenario Flashcards"
                        aria-label={`${subj.name} Scenario Flashcards`}
                        className="inline-flex h-7 w-7 items-center justify-center rounded-md text-[var(--ink-secondary)] hover:bg-indigo-50 hover:text-indigo-700 dark:hover:bg-indigo-950/50 dark:hover:text-indigo-300 transition"
                      >
                        <Layers className="h-3.5 w-3.5" />
                      </Link>
                    </div>
                  </div>
                </article>
              );
            })}
          </section>
        )}

        {/* Compact Color-Coding Legend Footer (with crisp visual department strips) */}
        <footer className="pt-2 pb-4 border-t border-[var(--border-hairline)] flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-[11px] text-[var(--ink-muted)]">
          <div className="flex flex-wrap items-center gap-3">
            {(Object.keys(DEPARTMENT_META) as Department[]).map((k) => {
              const dm = DEPARTMENT_META[k];
              return (
                <span key={k} className="inline-flex items-center gap-1.5">
                  <span className={cn("h-2 w-2 rounded-full", dm.dotClass)} />
                  {dm.shortLabel}
                </span>
              );
            })}
          </div>
          <div className="flex items-center gap-3">
            <span>100% Scenario-Based · UNEB 1–3 Rubric</span>
            <button
              type="button"
              onClick={() => setDrawer("guide")}
              className="underline decoration-dotted hover:text-[var(--ink-primary)] cursor-pointer"
            >
              Icon &amp; Color Guide
            </button>
          </div>
        </footer>
      </main>
    </AppShell>
  );
}
