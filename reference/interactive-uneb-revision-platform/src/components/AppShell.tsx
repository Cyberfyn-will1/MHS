"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  BarChart3,
  Bookmark,
  BookOpen,
  GraduationCap,
  HelpCircle,
  Layers,
  LayoutGrid,
  Minimize2,
  Moon,
  Search,
  SlidersHorizontal,
  Sparkles,
  Sun,
  Timer,
} from "lucide-react";
import { useApp } from "@/components/AppProvider";
import { IconButton } from "@/components/SubjectIcon";
import { GlobalDrawers } from "@/components/GlobalDrawers";
import { cn, formatDuration } from "@/lib/utils";

interface AppShellProps {
  activeSubjectSlug?: string;
  activeMode?: "summary" | "quiz" | "flashcards";
  onModeChange?: (mode: "summary" | "quiz" | "flashcards") => void;
  children: ReactNode;
}

export function AppShell({
  activeSubjectSlug,
  activeMode,
  onModeChange,
  children,
}: AppShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const {
    profile,
    drawer,
    setDrawer,
    focusMode,
    setFocusMode,
    toggleTheme,
    timerRunning,
    timerSecondsLeft,
  } = useApp();

  const isHub = pathname === "/";
  const fallbackSlug =
    activeSubjectSlug ?? profile.lastSubjectSlug ?? "physics-olevel";

  const navigateMode = (mode: "summary" | "quiz" | "flashcards") => {
    if (onModeChange && activeSubjectSlug) {
      onModeChange(mode);
    } else {
      router.push(`/study/${fallbackSlug}?mode=${mode}`);
    }
  };

  return (
    <div className="flex min-h-screen w-full bg-[var(--canvas)] text-[var(--ink-primary)]">
      {/* Slim 64px Functional Icon-Only Left Rail (Desktop) */}
      {!focusMode && (
        <aside
          aria-label="Primary icon navigation"
          className="no-print hidden md:flex fixed inset-y-0 left-0 z-30 w-16 flex-col items-center justify-between border-r border-[var(--border-hairline)] bg-[var(--surface)] py-3"
        >
          <div className="flex flex-col items-center gap-1.5">
            {/* Brand Crest */}
            <Link
              href="/"
              aria-label="UNEB Studio Home"
              title="UNEB Studio — S1–S6 Revision Hub"
              className="mb-2 flex h-10 w-10 items-center justify-center rounded-xl bg-teal-700 text-white shadow-sm hover:bg-teal-600 transition dark:bg-teal-500 dark:text-slate-950"
            >
              <GraduationCap className="h-5 w-5" strokeWidth={2.1} />
            </Link>

            <IconButton
              label="Revision Hub (S1–S6)"
              tooltipSide="right"
              active={isHub}
              onClick={() => router.push("/")}
            >
              <LayoutGrid className="h-[18px] w-[18px]" />
            </IconButton>

            <IconButton
              label="Scenario Summaries"
              tooltipSide="right"
              active={!isHub && activeMode === "summary"}
              onClick={() => navigateMode("summary")}
            >
              <BookOpen className="h-[18px] w-[18px]" />
            </IconButton>

            <IconButton
              label="Quiz Generator"
              tooltipSide="right"
              active={!isHub && activeMode === "quiz"}
              onClick={() => navigateMode("quiz")}
            >
              <Sparkles className="h-[18px] w-[18px]" />
            </IconButton>

            <IconButton
              label="Scenario Flashcards"
              tooltipSide="right"
              active={!isHub && activeMode === "flashcards"}
              onClick={() => navigateMode("flashcards")}
            >
              <Layers className="h-[18px] w-[18px]" />
            </IconButton>

            <div className="my-1.5 h-px w-7 bg-[var(--border-hairline)]" />

            <IconButton
              label="Quick Search"
              shortcut="⌘K"
              tooltipSide="right"
              active={drawer === "search"}
              onClick={() => setDrawer(drawer === "search" ? "none" : "search")}
            >
              <Search className="h-[18px] w-[18px]" />
            </IconButton>

            <IconButton
              label="Saved & Quiz History"
              tooltipSide="right"
              active={drawer === "bookmarks"}
              onClick={() =>
                setDrawer(drawer === "bookmarks" ? "none" : "bookmarks")
              }
            >
              <Bookmark className="h-[18px] w-[18px]" />
            </IconButton>

            <IconButton
              label="Mastery Snapshot"
              tooltipSide="right"
              active={drawer === "progress"}
              onClick={() =>
                setDrawer(drawer === "progress" ? "none" : "progress")
              }
            >
              <BarChart3 className="h-[18px] w-[18px]" />
            </IconButton>

            <IconButton
              label={
                timerRunning
                  ? `Focus Timer (${formatDuration(timerSecondsLeft)})`
                  : "Focus Timer"
              }
              tooltipSide="right"
              badgeDot={timerRunning}
              active={drawer === "timer"}
              onClick={() => setDrawer(drawer === "timer" ? "none" : "timer")}
            >
              <Timer className="h-[18px] w-[18px]" />
            </IconButton>
          </div>

          <div className="flex flex-col items-center gap-1.5">
            <IconButton
              label="UNEB Guide & Colors"
              tooltipSide="right"
              active={drawer === "guide"}
              onClick={() => setDrawer(drawer === "guide" ? "none" : "guide")}
            >
              <HelpCircle className="h-[18px] w-[18px]" />
            </IconButton>

            <IconButton
              label={
                profile.theme === "dark"
                  ? "Switch to Light Theme"
                  : "Switch to Dark Theme"
              }
              tooltipSide="right"
              onClick={toggleTheme}
            >
              {profile.theme === "dark" ? (
                <Sun className="h-[18px] w-[18px] text-amber-400" />
              ) : (
                <Moon className="h-[18px] w-[18px]" />
              )}
            </IconButton>

            <IconButton
              label="Study Preferences"
              tooltipSide="right"
              active={drawer === "preferences"}
              onClick={() =>
                setDrawer(drawer === "preferences" ? "none" : "preferences")
              }
            >
              <SlidersHorizontal className="h-[18px] w-[18px]" />
            </IconButton>
          </div>
        </aside>
      )}

      {/* Main Content Workspace */}
      <div
        className={cn(
          "flex-1 min-w-0 flex flex-col pb-16 md:pb-0 transition-all duration-200",
          !focusMode && "md:pl-16"
        )}
      >
        {children}
      </div>

      {/* Floating Exit Focus Mode button */}
      {focusMode && (
        <button
          type="button"
          onClick={() => setFocusMode(false)}
          className="no-print fixed bottom-5 right-5 z-40 inline-flex items-center gap-1.5 rounded-full border border-[var(--border-hairline)] bg-[var(--surface)]/95 px-3.5 py-2 text-xs font-medium text-[var(--ink-primary)] shadow-lg backdrop-blur hover:bg-[var(--surface-subtle)] cursor-pointer"
        >
          <Minimize2 className="h-3.5 w-3.5 text-teal-600 dark:text-teal-400" />
          Exit Focus Mode
          <kbd className="ml-1 font-mono text-[10px] text-[var(--ink-muted)]">
            ESC
          </kbd>
        </button>
      )}

      {/* Mobile Bottom Icon Navigation Bar */}
      {!focusMode && (
        <nav
          aria-label="Mobile navigation"
          className="no-print md:hidden fixed inset-x-0 bottom-0 z-30 flex h-15 items-center justify-around border-t border-[var(--border-hairline)] bg-[var(--surface)]/95 backdrop-blur-md px-2"
        >
          <MobileNavBtn
            label="Subjects"
            active={isHub && drawer === "none"}
            onClick={() => {
              setDrawer("none");
              router.push("/");
            }}
            icon={<LayoutGrid className="h-4 w-4" />}
          />
          <MobileNavBtn
            label="Search"
            active={drawer === "search"}
            onClick={() => setDrawer("search")}
            icon={<Search className="h-4 w-4" />}
          />
          <MobileNavBtn
            label="Saved"
            active={drawer === "bookmarks"}
            onClick={() => setDrawer("bookmarks")}
            icon={<Bookmark className="h-4 w-4" />}
          />
          <MobileNavBtn
            label="Progress"
            active={drawer === "progress"}
            onClick={() => setDrawer("progress")}
            icon={<BarChart3 className="h-4 w-4" />}
          />
          <MobileNavBtn
            label="Prefs"
            active={drawer === "preferences"}
            onClick={() => setDrawer("preferences")}
            icon={<SlidersHorizontal className="h-4 w-4" />}
          />
        </nav>
      )}

      <GlobalDrawers />
    </div>
  );
}

function MobileNavBtn({
  label,
  active,
  onClick,
  icon,
}: {
  label: string;
  active: boolean;
  onClick: () => void;
  icon: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "flex flex-col items-center justify-center gap-0.5 rounded-lg px-3 py-1.5 text-[10px] font-medium transition cursor-pointer",
        active
          ? "text-teal-700 dark:text-teal-300"
          : "text-[var(--ink-muted)]"
      )}
    >
      {icon}
      <span>{label}</span>
    </button>
  );
}
