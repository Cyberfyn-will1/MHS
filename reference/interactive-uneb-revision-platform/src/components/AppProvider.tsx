"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import type { SafeUserProfile } from "@/lib/profile";
import type { ClassLevel } from "@/db/schema";

export type ActiveDrawer =
  | "none"
  | "search"
  | "bookmarks"
  | "progress"
  | "preferences"
  | "guide"
  | "timer";

export interface ContinueItem {
  subjectSlug: string;
  subjectName: string;
  subjectCode: string;
  department: string;
  topicId: number;
  topicSlug: string;
  topicTitle: string;
  classLevel: string;
  mode: string;
}

export interface StudyStats {
  masteredTopics: number;
  startedTopics: number;
  completedQuizzes: number;
  avgUnebScore: number | null;
  cardsReviewed: number;
  bookmarksCount: number;
  totalSubjects: number;
  totalTopics: number;
}

interface ToastMessage {
  id: number;
  text: string;
  tone: "neutral" | "success" | "warn";
}

interface PrefsPatch {
  displayName?: string;
  preferredClass?: ClassLevel;
  pinnedSubjectSlugs?: string[];
  theme?: "light" | "dark";
  fontSize?: "sm" | "base" | "lg";
  density?: "comfortable" | "compact";
  showHints?: boolean;
  highlightTerms?: boolean;
  autoExpandRubric?: boolean;
  onboardingDone?: boolean;
  lastSubjectSlug?: string | null;
  lastTopicId?: number | null;
  lastMode?: "summary" | "quiz" | "flashcards";
}

interface AppContextValue {
  profile: SafeUserProfile;
  stats: StudyStats;
  continueItem: ContinueItem | null;
  loaded: boolean;
  drawer: ActiveDrawer;
  setDrawer: (d: ActiveDrawer) => void;
  focusMode: boolean;
  setFocusMode: (v: boolean) => void;
  updatePreferences: (patch: PrefsPatch) => Promise<void>;
  toggleTheme: () => void;
  togglePinSubject: (slug: string, name?: string) => Promise<void>;
  refreshPreferences: () => Promise<void>;
  showToast: (text: string, tone?: "neutral" | "success" | "warn") => void;
  // Global study timer
  timerSecondsLeft: number;
  timerDuration: number;
  timerRunning: boolean;
  startTimerPreset: (minutes: number) => void;
  toggleTimer: () => void;
  resetTimer: () => void;
}

const DEFAULT_PROFILE: SafeUserProfile = {
  id: "local",
  displayName: "Scholar",
  email: null,
  hasAccount: false,
  preferredClass: "S3",
  pinnedSubjectSlugs: [
    "mathematics-olevel",
    "physics-olevel",
    "chemistry-olevel",
    "biology-olevel",
    "english-language-olevel",
    "history-political-education-olevel",
    "geography-olevel",
    "ict-olevel",
  ],
  theme: "light",
  fontSize: "base",
  density: "comfortable",
  showHints: true,
  highlightTerms: true,
  autoExpandRubric: true,
  onboardingDone: false,
  lastSubjectSlug: null,
  lastTopicId: null,
  lastMode: "summary",
  streakDays: 1,
};

const DEFAULT_STATS: StudyStats = {
  masteredTopics: 0,
  startedTopics: 0,
  completedQuizzes: 0,
  avgUnebScore: null,
  cardsReviewed: 0,
  bookmarksCount: 0,
  totalSubjects: 49,
  totalTopics: 218,
};

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({
  initialProfile,
  children,
}: {
  initialProfile: SafeUserProfile | null;
  children: ReactNode;
}) {
  const [profile, setProfile] = useState<SafeUserProfile>(
    initialProfile ?? DEFAULT_PROFILE
  );
  const [stats, setStats] = useState<StudyStats>(DEFAULT_STATS);
  const [continueItem, setContinueItem] = useState<ContinueItem | null>(null);
  const [loaded, setLoaded] = useState<boolean>(Boolean(initialProfile));
  const [drawer, setDrawer] = useState<ActiveDrawer>("none");
  const [focusMode, setFocusMode] = useState(false);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const toastCounter = useRef(1);

  // Study timer state (default 25 min Pomodoro)
  const [timerDuration, setTimerDuration] = useState(25 * 60);
  const [timerSecondsLeft, setTimerSecondsLeft] = useState(25 * 60);
  const [timerRunning, setTimerRunning] = useState(false);

  const showToast = useCallback(
    (text: string, tone: "neutral" | "success" | "warn" = "neutral") => {
      const id = toastCounter.current++;
      setToasts((prev) => [...prev.slice(-2), { id, text, tone }]);
      window.setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 2800);
    },
    []
  );

  const applyThemeDom = useCallback((theme: "light" | "dark") => {
    const root = document.documentElement;
    if (theme === "dark") {
      root.classList.add("dark");
    } else {
      root.classList.remove("dark");
    }
    try {
      localStorage.setItem("uneb_theme", theme);
    } catch {
      // ignore storage quota errors
    }
  }, []);

  const refreshPreferences = useCallback(async () => {
    try {
      const res = await fetch("/api/preferences", { cache: "no-store" });
      if (!res.ok) return;
      const data = await res.json();
      if (data.profile) {
        setProfile(data.profile);
        applyThemeDom(data.profile.theme);
      }
      if (data.stats) setStats(data.stats);
      setContinueItem(data.continueItem ?? null);
      setLoaded(true);
    } catch {
      setLoaded(true);
    }
  }, [applyThemeDom]);

  useEffect(() => {
    let active = true;
    fetch("/api/preferences", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!active || !data) return;
        if (data.profile) {
          setProfile(data.profile);
          applyThemeDom(data.profile.theme);
        }
        if (data.stats) setStats(data.stats);
        setContinueItem(data.continueItem ?? null);
        setLoaded(true);
      })
      .catch(() => {
        if (active) setLoaded(true);
      });
    return () => {
      active = false;
    };
  }, [applyThemeDom]);

  const updatePreferences = useCallback(
    async (patch: PrefsPatch) => {
      // Optimistic update
      setProfile((prev) => ({
        ...prev,
        ...patch,
      }));
      if (patch.theme) {
        applyThemeDom(patch.theme);
      }
      try {
        const res = await fetch("/api/preferences", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(patch),
        });
        if (res.ok) {
          const data = await res.json();
          if (data.profile) {
            setProfile(data.profile);
            applyThemeDom(data.profile.theme);
          }
        }
      } catch {
        showToast("Could not save preference right now.", "warn");
      }
    },
    [applyThemeDom, showToast]
  );

  const toggleTheme = useCallback(() => {
    const next = profile.theme === "dark" ? "light" : "dark";
    void updatePreferences({ theme: next });
    showToast(next === "dark" ? "Dark theme enabled" : "Light theme enabled");
  }, [profile.theme, updatePreferences, showToast]);

  const togglePinSubject = useCallback(
    async (slug: string, name?: string) => {
      const exists = profile.pinnedSubjectSlugs.includes(slug);
      const next = exists
        ? profile.pinnedSubjectSlugs.filter((s) => s !== slug)
        : [...profile.pinnedSubjectSlugs, slug];
      await updatePreferences({ pinnedSubjectSlugs: next });
      showToast(
        exists
          ? `Removed ${name ?? "subject"} from My Subjects`
          : `Pinned ${name ?? "subject"} to My Subjects`,
        "success"
      );
    },
    [profile.pinnedSubjectSlugs, updatePreferences, showToast]
  );

  // Global keyboard shortcuts: Cmd/Ctrl+K for search, Escape to close drawer/focus
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setDrawer((prev) => (prev === "search" ? "none" : "search"));
      } else if (e.key === "Escape") {
        if (drawer !== "none") {
          setDrawer("none");
        } else if (focusMode) {
          setFocusMode(false);
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [drawer, focusMode]);

  // Global revision countdown timer
  useEffect(() => {
    if (!timerRunning) return;
    const id = window.setInterval(() => {
      setTimerSecondsLeft((prev) => {
        if (prev <= 1) {
          setTimerRunning(false);
          showToast("Revision session complete! Take a short break.", "success");
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [timerRunning, showToast]);

  const startTimerPreset = useCallback((minutes: number) => {
    const secs = minutes * 60;
    setTimerDuration(secs);
    setTimerSecondsLeft(secs);
    setTimerRunning(true);
  }, []);

  const toggleTimer = useCallback(() => {
    setTimerRunning((prev) => {
      if (!prev && timerSecondsLeft === 0) {
        setTimerSecondsLeft(timerDuration);
      }
      return !prev;
    });
  }, [timerDuration, timerSecondsLeft]);

  const resetTimer = useCallback(() => {
    setTimerRunning(false);
    setTimerSecondsLeft(timerDuration);
  }, [timerDuration]);

  const value = useMemo<AppContextValue>(
    () => ({
      profile,
      stats,
      continueItem,
      loaded,
      drawer,
      setDrawer,
      focusMode,
      setFocusMode,
      updatePreferences,
      toggleTheme,
      togglePinSubject,
      refreshPreferences,
      showToast,
      timerSecondsLeft,
      timerDuration,
      timerRunning,
      startTimerPreset,
      toggleTimer,
      resetTimer,
    }),
    [
      profile,
      stats,
      continueItem,
      loaded,
      drawer,
      focusMode,
      updatePreferences,
      toggleTheme,
      togglePinSubject,
      refreshPreferences,
      showToast,
      timerSecondsLeft,
      timerDuration,
      timerRunning,
      startTimerPreset,
      toggleTimer,
      resetTimer,
    ]
  );

  return (
    <AppContext.Provider value={value}>
      {children}
      {/* Subtle toast stack */}
      {toasts.length > 0 && (
        <div
          aria-live="polite"
          className="no-print fixed bottom-20 md:bottom-5 right-5 z-[100] flex flex-col gap-2 pointer-events-none"
        >
          {toasts.map((t) => (
            <div
              key={t.id}
              className={`rounded-lg border px-3.5 py-2 text-xs font-medium shadow-lg backdrop-blur-md transition-all ${
                t.tone === "success"
                  ? "bg-emerald-950/95 text-emerald-100 border-emerald-700/70 dark:bg-emerald-900/95"
                  : t.tone === "warn"
                    ? "bg-amber-950/95 text-amber-100 border-amber-700/70"
                    : "bg-slate-900/95 text-slate-100 border-slate-700/70"
              }`}
            >
              {t.text}
            </div>
          ))}
        </div>
      )}
    </AppContext.Provider>
  );
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error("useApp must be used inside AppProvider");
  return ctx;
}
