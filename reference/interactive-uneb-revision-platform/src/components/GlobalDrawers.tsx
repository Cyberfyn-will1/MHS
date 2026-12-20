"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  Award,
  BarChart3,
  Bookmark,
  BookOpen,
  Check,
  CheckCircle2,
  Flame,
  HelpCircle,
  History,
  Layers,
  LogOut,
  Moon,
  Pause,
  Play,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Sparkles,
  Sun,
  Timer,
  UserCheck,
  X,
} from "lucide-react";
import { useApp } from "@/components/AppProvider";
import { SubjectIcon } from "@/components/SubjectIcon";
import {
  CLASS_LEVELS,
  COMBINATION_PRESETS,
  DEPARTMENT_META,
  UNEB_COMMAND_VERBS,
} from "@/lib/constants";
import type { Department } from "@/db/schema";
import { cn, formatDuration } from "@/lib/utils";

interface SearchSubject {
  id: number;
  slug: string;
  name: string;
  code: string;
  levelGroup: string;
  department: Department;
  iconName: string;
}

interface SearchTopic {
  id: number;
  slug: string;
  title: string;
  classLevel: string;
  contextLocation: string;
  subjectSlug: string;
  subjectName: string;
  subjectCode: string;
  department: Department;
}

interface SavedTopicRow {
  id: number;
  slug: string;
  title: string;
  classLevel: string;
  subjectSlug: string;
  subjectName: string;
  subjectCode: string;
  department: Department;
}

interface SavedCardRow {
  id: number;
  topicId: number;
  taskQuestion: string;
  scenarioPrompt: string;
  topicTitle: string;
  topicSlug: string;
  classLevel: string;
  subjectSlug: string;
  subjectName: string;
  department: Department;
}

interface AttemptSummary {
  id: number;
  subjectSlug: string;
  subjectName: string;
  subjectCode: string;
  department: Department;
  classLevel: string;
  title: string;
  status: string;
  totalScore: number;
  maxScore: number;
  competencyLevel: string | null;
  createdAt: string;
}

export function GlobalDrawers() {
  const { drawer, setDrawer } = useApp();

  if (drawer === "none") return null;

  return (
    <div
      className="no-print fixed inset-0 z-50 flex items-start justify-center bg-slate-950/45 backdrop-blur-[2px] transition-opacity"
      onClick={() => setDrawer("none")}
    >
      {drawer === "search" && (
        <div
          className="mt-16 mx-4 w-full max-w-2xl rounded-2xl border border-[var(--border-hairline)] bg-[var(--surface)] shadow-2xl overflow-hidden"
          onClick={(e) => e.stopPropagation()}
        >
          <SearchModalContent onClose={() => setDrawer("none")} />
        </div>
      )}

      {drawer === "timer" && (
        <div
          className="mt-20 mx-4 w-full max-w-sm rounded-2xl border border-[var(--border-hairline)] bg-[var(--surface)] shadow-2xl p-5"
          onClick={(e) => e.stopPropagation()}
        >
          <TimerModalContent onClose={() => setDrawer("none")} />
        </div>
      )}

      {(drawer === "bookmarks" ||
        drawer === "progress" ||
        drawer === "preferences" ||
        drawer === "guide") && (
        <aside
          className="ml-auto h-full w-full max-w-md border-l border-[var(--border-hairline)] bg-[var(--surface)] shadow-2xl flex flex-col overflow-hidden"
          onClick={(e) => e.stopPropagation()}
        >
          {drawer === "bookmarks" && (
            <BookmarksDrawer onClose={() => setDrawer("none")} />
          )}
          {drawer === "progress" && (
            <ProgressDrawer onClose={() => setDrawer("none")} />
          )}
          {drawer === "preferences" && (
            <PreferencesDrawer onClose={() => setDrawer("none")} />
          )}
          {drawer === "guide" && <GuideDrawer onClose={() => setDrawer("none")} />}
        </aside>
      )}
    </div>
  );
}

function DrawerHeader({
  icon,
  title,
  subtitle,
  onClose,
}: {
  icon: React.ReactNode;
  title: string;
  subtitle?: string;
  onClose: () => void;
}) {
  return (
    <div className="flex items-center justify-between border-b border-[var(--border-hairline)] px-5 py-4">
      <div className="flex items-center gap-2.5 min-w-0">
        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-teal-600/10 text-teal-700 dark:bg-teal-400/15 dark:text-teal-300">
          {icon}
        </div>
        <div className="min-w-0">
          <h2 className="text-sm font-semibold text-[var(--ink-primary)] truncate">
            {title}
          </h2>
          {subtitle && (
            <p className="text-xs text-[var(--ink-muted)] truncate">{subtitle}</p>
          )}
        </div>
      </div>
      <button
        type="button"
        onClick={onClose}
        aria-label="Close panel"
        className="flex h-8 w-8 items-center justify-center rounded-lg text-[var(--ink-muted)] hover:bg-[var(--surface-subtle)] hover:text-[var(--ink-primary)] cursor-pointer"
      >
        <X className="h-4 w-4" />
      </button>
    </div>
  );
}

function SearchModalContent({ onClose }: { onClose: () => void }) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [subjects, setSubjects] = useState<SearchSubject[]>([]);
  const [topics, setTopics] = useState<SearchTopic[]>([]);
  const [loading, setLoading] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    const t = window.setTimeout(async () => {
      setLoading(true);
      try {
        const res = await fetch(
          `/api/search?q=${encodeURIComponent(query.trim())}`,
          { signal: controller.signal }
        );
        if (res.ok) {
          const data = await res.json();
          setSubjects(data.subjects ?? []);
          setTopics(data.topics ?? []);
        }
      } catch {
        // aborted
      } finally {
        setLoading(false);
      }
    }, 140);
    return () => {
      window.clearTimeout(t);
      controller.abort();
    };
  }, [query]);

  const go = (url: string) => {
    onClose();
    router.push(url);
  };

  return (
    <div>
      <div className="flex items-center gap-3 border-b border-[var(--border-hairline)] px-4 py-3.5">
        <Search className="h-4 w-4 text-[var(--ink-muted)] shrink-0" />
        <input
          ref={inputRef}
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search any UNEB subject, paper code (535, P425), topic, or scenario location..."
          className="w-full bg-transparent text-sm text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] focus:outline-none"
        />
        {query && (
          <button
            type="button"
            onClick={() => setQuery("")}
            className="text-xs text-[var(--ink-muted)] hover:text-[var(--ink-primary)] cursor-pointer"
          >
            Clear
          </button>
        )}
        <button
          type="button"
          onClick={onClose}
          className="rounded border border-[var(--border-hairline)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--ink-muted)] cursor-pointer"
        >
          ESC
        </button>
      </div>

      <div className="max-h-[62vh] overflow-y-auto p-3 space-y-4">
        {loading && (
          <p className="px-2 py-1 text-xs text-[var(--ink-muted)]">Searching syllabus…</p>
        )}

        {subjects.length > 0 && (
          <div>
            <p className="px-2 pb-1.5 text-[11px] font-semibold uppercase tracking-wider text-[var(--ink-muted)]">
              {query.trim() ? "Matching Subjects" : "Popular UNEB Subjects"}
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
              {subjects.map((s) => {
                const dm = DEPARTMENT_META[s.department];
                return (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => go(`/study/${s.slug}`)}
                    className="flex items-center gap-2.5 rounded-lg border border-transparent px-2.5 py-2 text-left hover:bg-[var(--surface-subtle)] hover:border-[var(--border-hairline)] transition cursor-pointer"
                  >
                    <span
                      className={cn(
                        "flex h-8 w-8 shrink-0 items-center justify-center rounded-lg",
                        dm.iconBgClass
                      )}
                    >
                      <SubjectIcon name={s.iconName} className="h-4 w-4" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-xs font-semibold text-[var(--ink-primary)] truncate">
                        {s.name}
                      </span>
                      <span className="block font-mono text-[10px] text-[var(--ink-muted)]">
                        {s.code} · {s.levelGroup}
                      </span>
                    </span>
                    <ArrowRight className="h-3.5 w-3.5 text-[var(--ink-muted)]" />
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {topics.length > 0 && (
          <div>
            <p className="px-2 pb-1.5 text-[11px] font-semibold uppercase tracking-wider text-[var(--ink-muted)]">
              Scenario Topics ({topics.length})
            </p>
            <div className="space-y-1">
              {topics.map((t) => {
                const dm = DEPARTMENT_META[t.department];
                const baseUrl = `/study/${t.subjectSlug}?class=${t.classLevel}&topic=${t.slug}`;
                return (
                  <div
                    key={t.id}
                    className="flex items-center justify-between gap-2 rounded-lg px-2.5 py-2 hover:bg-[var(--surface-subtle)] transition"
                  >
                    <button
                      type="button"
                      onClick={() => go(`${baseUrl}&mode=summary`)}
                      className="min-w-0 flex-1 text-left cursor-pointer"
                    >
                      <div className="flex items-center gap-2">
                        <span className={cn("h-2 w-2 rounded-full shrink-0", dm.dotClass)} />
                        <span className="text-xs font-medium text-[var(--ink-primary)] truncate">
                          {t.title}
                        </span>
                      </div>
                      <p className="pl-4 text-[11px] text-[var(--ink-muted)] truncate">
                        {t.subjectName} ({t.subjectCode}) · {t.classLevel} · {t.contextLocation}
                      </p>
                    </button>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        title="Open Summary"
                        onClick={() => go(`${baseUrl}&mode=summary`)}
                        className="rounded p-1.5 text-[var(--ink-muted)] hover:bg-[var(--surface)] hover:text-teal-600 cursor-pointer"
                      >
                        <BookOpen className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        title="Open Quiz Generator"
                        onClick={() => go(`${baseUrl}&mode=quiz`)}
                        className="rounded p-1.5 text-[var(--ink-muted)] hover:bg-[var(--surface)] hover:text-amber-600 cursor-pointer"
                      >
                        <Sparkles className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        title="Open Flashcards"
                        onClick={() => go(`${baseUrl}&mode=flashcards`)}
                        className="rounded p-1.5 text-[var(--ink-muted)] hover:bg-[var(--surface)] hover:text-indigo-600 cursor-pointer"
                      >
                        <Layers className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {!loading && query.trim() && subjects.length === 0 && topics.length === 0 && (
          <div className="py-10 text-center">
            <p className="text-sm font-medium text-[var(--ink-secondary)]">
              No subjects or scenarios matched &ldquo;{query}&rdquo;.
            </p>
            <p className="mt-1 text-xs text-[var(--ink-muted)]">
              Try a topic keyword (e.g., osmosis, elasticity, electricity, P425).
            </p>
          </div>
        )}
      </div>
    </div>
  );
}

function BookmarksDrawer({ onClose }: { onClose: () => void }) {
  const { refreshPreferences } = useApp();
  const [tab, setTab] = useState<"topics" | "cards" | "quizzes">("topics");
  const [savedTopics, setSavedTopics] = useState<SavedTopicRow[]>([]);
  const [savedCards, setSavedCards] = useState<SavedCardRow[]>([]);
  const [attempts, setAttempts] = useState<AttemptSummary[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    (async () => {
      setLoading(true);
      try {
        const [bRes, qRes] = await Promise.all([
          fetch("/api/bookmarks", { cache: "no-store" }),
          fetch("/api/quizzes", { cache: "no-store" }),
        ]);
        if (!active) return;
        if (bRes.ok) {
          const b = await bRes.json();
          setSavedTopics(b.savedTopics ?? []);
          setSavedCards(b.savedFlashcards ?? []);
        }
        if (qRes.ok) {
          const q = await qRes.json();
          setAttempts(q.attempts ?? []);
        }
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const removeBookmark = async (itemType: "topic" | "flashcard", itemId: number) => {
    await fetch("/api/bookmarks", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ itemType, itemId }),
    });
    if (itemType === "topic") {
      setSavedTopics((prev) => prev.filter((t) => t.id !== itemId));
    } else {
      setSavedCards((prev) => prev.filter((c) => c.id !== itemId));
    }
    void refreshPreferences();
  };

  return (
    <>
      <DrawerHeader
        icon={<Bookmark className="h-4 w-4" />}
        title="Saved & Revision History"
        subtitle="Bookmarked scenarios, cards, and past quizzes"
        onClose={onClose}
      />
      <div className="flex border-b border-[var(--border-hairline)] px-4 pt-2 gap-1 bg-[var(--surface-subtle)]/50">
        {(
          [
            { id: "topics", label: `Topics (${savedTopics.length})`, icon: BookOpen },
            { id: "cards", label: `Cards (${savedCards.length})`, icon: Layers },
            { id: "quizzes", label: `Quizzes (${attempts.length})`, icon: History },
          ] as const
        ).map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={cn(
                "flex items-center gap-1.5 px-3 py-2 text-xs font-medium border-b-2 transition cursor-pointer",
                tab === item.id
                  ? "border-teal-600 text-teal-700 dark:border-teal-400 dark:text-teal-300"
                  : "border-transparent text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
              )}
            >
              <Icon className="h-3.5 w-3.5" />
              {item.label}
            </button>
          );
        })}
      </div>

      <div className="flex-1 overflow-y-auto p-4 space-y-2.5">
        {loading ? (
          <p className="text-xs text-[var(--ink-muted)] py-6 text-center">Loading…</p>
        ) : tab === "topics" ? (
          savedTopics.length === 0 ? (
            <EmptyNote text="No bookmarked scenario summaries yet. Click the Bookmark icon inside any topic to save it here." />
          ) : (
            savedTopics.map((t) => {
              const dm = DEPARTMENT_META[t.department];
              return (
                <div
                  key={t.id}
                  className={cn(
                    "flex items-center justify-between gap-2 rounded-xl border border-[var(--border-hairline)] border-l-[3px] bg-[var(--surface)] p-3",
                    dm.borderAccentClass
                  )}
                >
                  <Link
                    href={`/study/${t.subjectSlug}?class=${t.classLevel}&topic=${t.slug}&mode=summary`}
                    onClick={onClose}
                    className="min-w-0 flex-1"
                  >
                    <p className="text-xs font-semibold text-[var(--ink-primary)] truncate">
                      {t.title}
                    </p>
                    <p className="text-[11px] text-[var(--ink-muted)]">
                      {t.subjectName} ({t.subjectCode}) · {t.classLevel}
                    </p>
                  </Link>
                  <button
                    type="button"
                    onClick={() => void removeBookmark("topic", t.id)}
                    aria-label="Remove bookmark"
                    className="rounded-md p-1.5 text-[var(--ink-muted)] hover:bg-[var(--surface-subtle)] hover:text-rose-600 cursor-pointer"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              );
            })
          )
        ) : tab === "cards" ? (
          savedCards.length === 0 ? (
            <EmptyNote text="No starred flashcards yet. Star tricky scenario cards while reviewing to revisit them before exams." />
          ) : (
            savedCards.map((c) => {
              const dm = DEPARTMENT_META[c.department];
              return (
                <div
                  key={c.id}
                  className={cn(
                    "rounded-xl border border-[var(--border-hairline)] border-l-[3px] p-3 space-y-1",
                    dm.borderAccentClass
                  )}
                >
                  <div className="flex items-start justify-between gap-2">
                    <Link
                      href={`/study/${c.subjectSlug}?class=${c.classLevel}&topic=${c.topicSlug}&mode=flashcards`}
                      onClick={onClose}
                      className="text-xs font-medium text-[var(--ink-primary)] hover:underline line-clamp-2"
                    >
                      {c.taskQuestion}
                    </Link>
                    <button
                      type="button"
                      onClick={() => void removeBookmark("flashcard", c.id)}
                      aria-label="Remove card bookmark"
                      className="rounded p-1 text-[var(--ink-muted)] hover:text-rose-600 cursor-pointer"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  <p className="text-[11px] text-[var(--ink-muted)]">
                    {c.subjectName} · {c.classLevel} · {c.topicTitle}
                  </p>
                </div>
              );
            })
          )
        ) : attempts.length === 0 ? (
          <EmptyNote text="No quiz attempts yet. Open any subject and launch the Scenario Quiz Generator." />
        ) : (
          attempts.map((a) => {
            const levelBadge =
              a.competencyLevel === "Outstanding"
                ? "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800"
                : a.competencyLevel === "Moderate"
                  ? "bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800"
                  : a.status === "in_progress"
                    ? "bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700"
                    : "bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/50 dark:text-rose-300 dark:border-rose-800";
            return (
              <Link
                key={a.id}
                href={`/study/${a.subjectSlug}?mode=quiz&attempt=${a.id}`}
                onClick={onClose}
                className="block rounded-xl border border-[var(--border-hairline)] p-3 hover:bg-[var(--surface-subtle)] transition"
              >
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-semibold text-[var(--ink-primary)] truncate">
                    {a.title}
                  </p>
                  <span
                    className={cn(
                      "shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-medium",
                      levelBadge
                    )}
                  >
                    {a.status === "completed"
                      ? `${a.totalScore}/${a.maxScore}`
                      : "In progress"}
                  </span>
                </div>
                <p className="mt-1 text-[11px] text-[var(--ink-muted)]">
                  {a.subjectName} ({a.subjectCode}) ·{" "}
                  {a.competencyLevel ?? "Resume attempt"}
                </p>
              </Link>
            );
          })
        )}
      </div>
    </>
  );
}

function ProgressDrawer({ onClose }: { onClose: () => void }) {
  const { profile, stats, refreshPreferences } = useApp();

  useEffect(() => {
    void refreshPreferences();
  }, [refreshPreferences]);

  const pctMastered =
    stats.totalTopics > 0
      ? Math.round((stats.masteredTopics / stats.totalTopics) * 100)
      : 0;

  return (
    <>
      <DrawerHeader
        icon={<BarChart3 className="h-4 w-4" />}
        title="Revision Snapshot"
        subtitle={`${profile.displayName} · ${profile.preferredClass} compact mastery overview`}
        onClose={onClose}
      />
      <div className="flex-1 overflow-y-auto p-5 space-y-5">
        <div className="grid grid-cols-2 gap-3">
          <StatTile
            icon={<Flame className="h-4 w-4 text-amber-600 dark:text-amber-400" />}
            label="Study Streak"
            value={`${profile.streakDays} day${profile.streakDays === 1 ? "" : "s"}`}
          />
          <StatTile
            icon={<Award className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />}
            label="Avg UNEB Score"
            value={stats.avgUnebScore !== null ? `${stats.avgUnebScore} / 3.0` : "— / 3.0"}
          />
          <StatTile
            icon={<CheckCircle2 className="h-4 w-4 text-teal-600 dark:text-teal-400" />}
            label="Topics Mastered"
            value={`${stats.masteredTopics} / ${stats.totalTopics}`}
          />
          <StatTile
            icon={<Layers className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />}
            label="Cards Reviewed"
            value={String(stats.cardsReviewed)}
          />
        </div>

        <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-subtle)]/60 p-4 space-y-2.5">
          <div className="flex items-center justify-between text-xs">
            <span className="font-medium text-[var(--ink-primary)]">
              Syllabus Mastery Progress
            </span>
            <span className="font-mono text-[var(--ink-secondary)]">{pctMastered}%</span>
          </div>
          <div className="h-2 w-full rounded-full bg-[var(--border-hairline)] overflow-hidden">
            <div
              className="h-full rounded-full bg-emerald-600 dark:bg-emerald-400 transition-all duration-300"
              style={{ width: `${Math.max(pctMastered, stats.masteredTopics > 0 ? 3 : 0)}%` }}
            />
          </div>
          <p className="text-[11px] text-[var(--ink-muted)]">
            {stats.startedTopics} topics started · {stats.completedQuizzes} scenario quizzes completed ·{" "}
            {stats.bookmarksCount} saved items
          </p>
        </div>

        <div className="space-y-2.5">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--ink-muted)]">
            UNEB Competency Key
          </h3>
          <div className="space-y-2 text-xs">
            <div className="flex items-center justify-between rounded-lg border border-emerald-200/80 bg-emerald-50/70 px-3 py-2 dark:border-emerald-800/60 dark:bg-emerald-950/30">
              <span className="font-medium text-emerald-800 dark:text-emerald-300">
                Score 3 · Outstanding
              </span>
              <span className="font-mono text-[11px] text-emerald-700 dark:text-emerald-400">
                2.4 – 3.0 avg
              </span>
            </div>
            <div className="flex items-center justify-between rounded-lg border border-amber-200/80 bg-amber-50/70 px-3 py-2 dark:border-amber-800/60 dark:bg-amber-950/30">
              <span className="font-medium text-amber-800 dark:text-amber-300">
                Score 2 · Moderate
              </span>
              <span className="font-mono text-[11px] text-amber-700 dark:text-amber-400">
                1.5 – 2.3 avg
              </span>
            </div>
            <div className="flex items-center justify-between rounded-lg border border-rose-200/80 bg-rose-50/70 px-3 py-2 dark:border-rose-800/60 dark:bg-rose-950/30">
              <span className="font-medium text-rose-800 dark:text-rose-300">
                Score 1 · Basic
              </span>
              <span className="font-mono text-[11px] text-rose-700 dark:text-rose-400">
                &lt; 1.5 avg
              </span>
            </div>
          </div>
        </div>
      </div>
    </>
  );
}

function PreferencesDrawer({ onClose }: { onClose: () => void }) {
  const { profile, updatePreferences, refreshPreferences, showToast } = useApp();
  const [nameInput, setNameInput] = useState(profile.displayName);
  const [authMode, setAuthMode] = useState<"register" | "login">("register");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const handleSaveName = async () => {
    const trimmed = nameInput.trim();
    if (!trimmed || trimmed === profile.displayName) return;
    await updatePreferences({ displayName: trimmed, onboardingDone: true });
    showToast("Display name saved", "success");
  };

  const applyPreset = async (preset: (typeof COMBINATION_PRESETS)[number]) => {
    await updatePreferences({
      preferredClass: preset.defaultClass,
      pinnedSubjectSlugs: preset.slugs,
      onboardingDone: true,
    });
    showToast(`Applied ${preset.label}`, "success");
  };

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setAuthBusy(true);
    try {
      const res = await fetch("/api/auth/sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: authMode,
          email,
          password,
          displayName: nameInput.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setAuthError(data.error ?? "Authentication failed.");
        return;
      }
      setEmail("");
      setPassword("");
      await refreshPreferences();
      showToast(
        authMode === "register"
          ? "Progress synced to your account!"
          : "Signed in and restored progress!",
        "success"
      );
    } finally {
      setAuthBusy(false);
    }
  };

  const handleSignOut = async () => {
    await fetch("/api/auth/sync", { method: "DELETE" });
    await refreshPreferences();
    showToast("Signed out to a fresh study session");
  };

  return (
    <>
      <DrawerHeader
        icon={<SlidersHorizontal className="h-4 w-4" />}
        title="Study Preferences"
        subtitle="Tailor theme, class, combination & reading comfort"
        onClose={onClose}
      />
      <div className="flex-1 overflow-y-auto p-5 space-y-6">
        {/* Display name */}
        <section className="space-y-2">
          <label className="block text-xs font-semibold uppercase tracking-wider text-[var(--ink-muted)]">
            Your Name / Nickname
          </label>
          <div className="flex gap-2">
            <input
              type="text"
              value={nameInput}
              maxLength={40}
              onChange={(e) => setNameInput(e.target.value)}
              onBlur={() => void handleSaveName()}
              className="flex-1 rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-subtle)] px-3 py-2 text-sm text-[var(--ink-primary)] focus:outline-none focus:ring-2 focus:ring-teal-500/40"
            />
            <button
              type="button"
              onClick={() => void handleSaveName()}
              className="rounded-lg bg-teal-700 px-3 py-2 text-xs font-medium text-white hover:bg-teal-600 cursor-pointer"
            >
              Save
            </button>
          </div>
        </section>

        {/* Theme & Appearance */}
        <section className="space-y-2.5">
          <p className="text-xs font-semibold uppercase tracking-wider text-[var(--ink-muted)]">
            Theme & Reading Comfort
          </p>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => void updatePreferences({ theme: "light" })}
              className={cn(
                "flex items-center justify-center gap-2 rounded-lg border px-3 py-2.5 text-xs font-medium transition cursor-pointer",
                profile.theme === "light"
                  ? "border-teal-600 bg-teal-50 text-teal-800 dark:bg-teal-950/50 dark:text-teal-300"
                  : "border-[var(--border-hairline)] text-[var(--ink-secondary)] hover:bg-[var(--surface-subtle)]"
              )}
            >
              <Sun className="h-4 w-4" />
              Light (Paper)
            </button>
            <button
              type="button"
              onClick={() => void updatePreferences({ theme: "dark" })}
              className={cn(
                "flex items-center justify-center gap-2 rounded-lg border px-3 py-2.5 text-xs font-medium transition cursor-pointer",
                profile.theme === "dark"
                  ? "border-teal-400 bg-teal-950/60 text-teal-200"
                  : "border-[var(--border-hairline)] text-[var(--ink-secondary)] hover:bg-[var(--surface-subtle)]"
              )}
            >
              <Moon className="h-4 w-4" />
              Dark (Slate)
            </button>
          </div>

          <div className="grid grid-cols-3 gap-1.5 pt-1">
            {(
              [
                { id: "sm", label: "Compact A-" },
                { id: "base", label: "Standard A" },
                { id: "lg", label: "Large A+" },
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => void updatePreferences({ fontSize: f.id })}
                className={cn(
                  "rounded-lg border px-2.5 py-1.5 text-xs font-medium transition cursor-pointer",
                  profile.fontSize === f.id
                    ? "border-teal-600 bg-teal-600/10 text-teal-700 dark:border-teal-400 dark:text-teal-300"
                    : "border-[var(--border-hairline)] text-[var(--ink-secondary)] hover:bg-[var(--surface-subtle)]"
                )}
              >
                {f.label}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-2 gap-1.5">
            {(["comfortable", "compact"] as const).map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => void updatePreferences({ density: d })}
                className={cn(
                  "rounded-lg border px-2.5 py-1.5 text-xs font-medium capitalize transition cursor-pointer",
                  profile.density === d
                    ? "border-teal-600 bg-teal-600/10 text-teal-700 dark:border-teal-400 dark:text-teal-300"
                    : "border-[var(--border-hairline)] text-[var(--ink-secondary)] hover:bg-[var(--surface-subtle)]"
                )}
              >
                {d} Cards
              </button>
            ))}
          </div>
        </section>

        {/* Default Class */}
        <section className="space-y-2">
          <p className="text-xs font-semibold uppercase tracking-wider text-[var(--ink-muted)]">
            Default Class Level
          </p>
          <div className="grid grid-cols-6 gap-1.5">
            {CLASS_LEVELS.map((cl) => (
              <button
                key={cl.code}
                type="button"
                onClick={() =>
                  void updatePreferences({
                    preferredClass: cl.code,
                    onboardingDone: true,
                  })
                }
                className={cn(
                  "rounded-lg border py-2 text-xs font-semibold font-mono transition cursor-pointer",
                  profile.preferredClass === cl.code
                    ? "border-teal-600 bg-teal-700 text-white dark:bg-teal-500 dark:text-slate-950"
                    : "border-[var(--border-hairline)] text-[var(--ink-secondary)] hover:bg-[var(--surface-subtle)]"
                )}
              >
                {cl.code}
              </button>
            ))}
          </div>
        </section>

        {/* Quick Subject Combination Presets */}
        <section className="space-y-2">
          <p className="text-xs font-semibold uppercase tracking-wider text-[var(--ink-muted)]">
            Quick UNEB Combination Presets
          </p>
          <div className="space-y-1.5">
            {COMBINATION_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                onClick={() => void applyPreset(preset)}
                className="flex w-full items-center justify-between rounded-lg border border-[var(--border-hairline)] px-3 py-2 text-left text-xs hover:bg-[var(--surface-subtle)] transition cursor-pointer"
              >
                <span className="font-medium text-[var(--ink-primary)]">
                  {preset.label}
                </span>
                <span className="font-mono text-[10px] text-[var(--ink-muted)]">
                  {preset.level}
                </span>
              </button>
            ))}
          </div>
        </section>

        {/* Study Assistance Toggles */}
        <section className="space-y-2">
          <p className="text-xs font-semibold uppercase tracking-wider text-[var(--ink-muted)]">
            Scenario Study Aids
          </p>
          <ToggleRow
            label="Highlight examiner key terms in summaries"
            checked={profile.highlightTerms}
            onToggle={() =>
              void updatePreferences({ highlightTerms: !profile.highlightTerms })
            }
          />
          <ToggleRow
            label="Allow hint icon in quizzes & flashcards"
            checked={profile.showHints}
            onToggle={() => void updatePreferences({ showHints: !profile.showHints })}
          />
          <ToggleRow
            label="Auto-expand UNEB 1–3 scoring rubric"
            checked={profile.autoExpandRubric}
            onToggle={() =>
              void updatePreferences({ autoExpandRubric: !profile.autoExpandRubric })
            }
          />
        </section>

        {/* Optional Cross-Device Account Sync */}
        <section className="rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-subtle)]/60 p-4 space-y-3">
          <div className="flex items-center gap-2">
            <UserCheck className="h-4 w-4 text-teal-600 dark:text-teal-400" />
            <h3 className="text-xs font-semibold text-[var(--ink-primary)]">
              Optional Progress Sync
            </h3>
          </div>
          {profile.hasAccount && profile.email ? (
            <div className="space-y-2.5">
              <p className="text-xs text-[var(--ink-secondary)]">
                Synced to <span className="font-mono font-medium">{profile.email}</span>
              </p>
              <button
                type="button"
                onClick={() => void handleSignOut()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--surface)] px-3 py-1.5 text-xs font-medium text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30 cursor-pointer"
              >
                <LogOut className="h-3.5 w-3.5" />
                Sign out
              </button>
            </div>
          ) : (
            <form onSubmit={(e) => void handleAuthSubmit(e)} className="space-y-2.5">
              <p className="text-[11px] text-[var(--ink-muted)] leading-relaxed">
                No login required on this device. Add an email to restore bookmarks and mastery on shared school computers.
              </p>
              <div className="flex gap-1 rounded-lg bg-[var(--surface)] p-0.5 border border-[var(--border-hairline)]">
                {(["register", "login"] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => {
                      setAuthMode(m);
                      setAuthError(null);
                    }}
                    className={cn(
                      "flex-1 rounded-md py-1 text-[11px] font-medium cursor-pointer",
                      authMode === m
                        ? "bg-teal-700 text-white dark:bg-teal-500 dark:text-slate-950"
                        : "text-[var(--ink-muted)]"
                    )}
                  >
                    {m === "register" ? "Save Profile" : "Sign In"}
                  </button>
                ))}
              </div>
              <input
                type="email"
                required
                placeholder="student@example.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--surface)] px-3 py-1.5 text-xs text-[var(--ink-primary)] focus:outline-none focus:ring-2 focus:ring-teal-500/40"
              />
              <input
                type="password"
                required
                minLength={6}
                placeholder="Password (6+ characters)"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--surface)] px-3 py-1.5 text-xs text-[var(--ink-primary)] focus:outline-none focus:ring-2 focus:ring-teal-500/40"
              />
              {authError && (
                <p className="text-[11px] text-rose-600 dark:text-rose-400">
                  {authError}
                </p>
              )}
              <button
                type="submit"
                disabled={authBusy}
                className="w-full rounded-lg bg-teal-700 py-2 text-xs font-medium text-white hover:bg-teal-600 disabled:opacity-50 cursor-pointer"
              >
                {authBusy
                  ? "Syncing…"
                  : authMode === "register"
                    ? "Link & Save Current Progress"
                    : "Sign In to Profile"}
              </button>
            </form>
          )}
        </section>
      </div>
    </>
  );
}

function GuideDrawer({ onClose }: { onClose: () => void }) {
  return (
    <>
      <DrawerHeader
        icon={<HelpCircle className="h-4 w-4" />}
        title="UNEB Guide & Color Coding"
        subtitle="Department colors, scenario command verbs & shortcuts"
        onClose={onClose}
      />
      <div className="flex-1 overflow-y-auto p-5 space-y-6">
        <section className="space-y-2.5">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--ink-muted)]">
            Semantic Subject Color Coding
          </h3>
          <div className="space-y-2">
            {(Object.keys(DEPARTMENT_META) as Department[]).map((k) => {
              const d = DEPARTMENT_META[k];
              return (
                <div
                  key={k}
                  className={cn(
                    "rounded-lg border border-l-[3px] px-3 py-2",
                    d.softSurfaceClass,
                    d.borderAccentClass
                  )}
                >
                  <p className={cn("text-xs font-semibold", d.textClass)}>
                    {d.label}
                  </p>
                  <p className="text-[11px] text-[var(--ink-secondary)]">
                    {d.description}
                  </p>
                </div>
              );
            })}
          </div>
        </section>

        <section className="space-y-2.5">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--ink-muted)]">
            UNEB Scenario Command Verbs
          </h3>
          <div className="space-y-2">
            {UNEB_COMMAND_VERBS.map((item) => (
              <div
                key={item.verb}
                className="rounded-lg border border-[var(--border-hairline)] p-3 space-y-1"
              >
                <p className="text-xs font-semibold text-[var(--ink-primary)]">
                  {item.verb}
                </p>
                <p className="text-[11px] text-[var(--ink-secondary)]">
                  {item.meaning}
                </p>
                <p className="text-[11px] text-teal-700 dark:text-teal-300">
                  Tip: {item.tip}
                </p>
              </div>
            ))}
          </div>
        </section>

        <section className="space-y-2">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--ink-muted)]">
            Keyboard Shortcuts
          </h3>
          <div className="rounded-lg border border-[var(--border-hairline)] divide-y divide-[var(--border-hairline)] text-xs">
            {[
              ["Ctrl / ⌘ + K", "Quick search all subjects & scenarios"],
              ["Space", "Flip active scenario flashcard"],
              ["1 / 2 / 3 / 4", "Rate flashcard (Again / Hard / Good / Easy)"],
              ["Esc", "Close drawer or exit Focus Mode"],
            ].map(([key, desc]) => (
              <div key={key} className="flex items-center justify-between px-3 py-2">
                <span className="text-[var(--ink-secondary)]">{desc}</span>
                <kbd className="rounded bg-[var(--surface-subtle)] border border-[var(--border-hairline)] px-1.5 py-0.5 font-mono text-[10px]">
                  {key}
                </kbd>
              </div>
            ))}
          </div>
        </section>
      </div>
    </>
  );
}

function TimerModalContent({ onClose }: { onClose: () => void }) {
  const {
    timerSecondsLeft,
    timerDuration,
    timerRunning,
    startTimerPreset,
    toggleTimer,
    resetTimer,
  } = useApp();

  const progressPct =
    timerDuration > 0
      ? Math.round(((timerDuration - timerSecondsLeft) / timerDuration) * 100)
      : 0;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Timer className="h-4 w-4 text-teal-600 dark:text-teal-400" />
          <h2 className="text-sm font-semibold text-[var(--ink-primary)]">
            Revision Focus Timer
          </h2>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close timer"
          className="rounded-lg p-1 text-[var(--ink-muted)] hover:bg-[var(--surface-subtle)] cursor-pointer"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-subtle)] py-6 text-center space-y-2">
        <p className="font-mono text-4xl font-semibold tracking-tight text-[var(--ink-primary)]">
          {formatDuration(timerSecondsLeft)}
        </p>
        <div className="mx-auto h-1.5 w-48 rounded-full bg-[var(--border-hairline)] overflow-hidden">
          <div
            className="h-full bg-teal-600 dark:bg-teal-400 transition-all duration-500"
            style={{ width: `${progressPct}%` }}
          />
        </div>
        <p className="text-[11px] text-[var(--ink-muted)]">
          {timerRunning ? "Focus session active — keeps ticking in background" : "Paused / Ready"}
        </p>
      </div>

      <div className="grid grid-cols-4 gap-1.5">
        {[15, 25, 45, 60].map((min) => (
          <button
            key={min}
            type="button"
            onClick={() => startTimerPreset(min)}
            className={cn(
              "rounded-lg border py-1.5 font-mono text-xs font-medium transition cursor-pointer",
              timerDuration === min * 60
                ? "border-teal-600 bg-teal-600/10 text-teal-700 dark:border-teal-400 dark:text-teal-300"
                : "border-[var(--border-hairline)] text-[var(--ink-secondary)] hover:bg-[var(--surface-subtle)]"
            )}
          >
            {min}m
          </button>
        ))}
      </div>

      <div className="flex gap-2">
        <button
          type="button"
          onClick={toggleTimer}
          className="flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-teal-700 py-2 text-xs font-medium text-white hover:bg-teal-600 cursor-pointer"
        >
          {timerRunning ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
          {timerRunning ? "Pause" : "Start Focus"}
        </button>
        <button
          type="button"
          onClick={resetTimer}
          aria-label="Reset timer"
          className="flex items-center justify-center gap-1 rounded-lg border border-[var(--border-hairline)] px-3 py-2 text-xs font-medium text-[var(--ink-secondary)] hover:bg-[var(--surface-subtle)] cursor-pointer"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          Reset
        </button>
      </div>
    </div>
  );
}

function StatTile({
  icon,
  label,
  value,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
}) {
  return (
    <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--surface)] p-3.5 space-y-1.5">
      <div className="flex items-center gap-1.5">
        {icon}
        <span className="text-[11px] text-[var(--ink-muted)]">{label}</span>
      </div>
      <p className="font-mono text-lg font-semibold text-[var(--ink-primary)]">
        {value}
      </p>
    </div>
  );
}

function ToggleRow({
  label,
  checked,
  onToggle,
}: {
  label: string;
  checked: boolean;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onToggle}
      className="flex w-full items-center justify-between gap-3 rounded-lg border border-[var(--border-hairline)] px-3 py-2.5 text-left text-xs hover:bg-[var(--surface-subtle)] transition cursor-pointer"
    >
      <span className="text-[var(--ink-primary)]">{label}</span>
      <span
        className={cn(
          "flex h-5 w-5 shrink-0 items-center justify-center rounded-md border transition",
          checked
            ? "border-teal-600 bg-teal-700 text-white dark:bg-teal-500 dark:text-slate-950"
            : "border-[var(--border-hairline)] bg-[var(--surface)]"
        )}
      >
        {checked && <Check className="h-3 w-3" strokeWidth={2.8} />}
      </span>
    </button>
  );
}

function EmptyNote({ text }: { text: string }) {
  return (
    <div className="rounded-xl border border-dashed border-[var(--border-hairline)] p-6 text-center text-xs text-[var(--ink-muted)] leading-relaxed">
      {text}
    </div>
  );
}
