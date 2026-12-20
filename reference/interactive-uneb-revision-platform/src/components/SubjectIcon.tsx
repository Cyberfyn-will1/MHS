"use client";

import type { ButtonHTMLAttributes, ReactNode } from "react";
import {
  Activity,
  Atom,
  BookOpen,
  BookText,
  Briefcase,
  Calculator,
  Compass,
  Feather,
  FlaskConical,
  Globe,
  HeartHandshake,
  Landmark,
  Languages,
  Laptop,
  Lightbulb,
  MessageSquare,
  Microscope,
  Moon,
  Music,
  Palette,
  Sprout,
  TrendingUp,
  Utensils,
  Wrench,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";

const ICON_MAP: Record<string, LucideIcon> = {
  Calculator,
  Atom,
  FlaskConical,
  Microscope,
  BookText,
  BookOpen,
  Landmark,
  Globe,
  Laptop,
  Sprout,
  Briefcase,
  HeartHandshake,
  Moon,
  Languages,
  Feather,
  MessageSquare,
  Palette,
  Utensils,
  Wrench,
  Activity,
  Music,
  TrendingUp,
  Compass,
  Lightbulb,
};

export function SubjectIcon({
  name,
  className,
}: {
  name: string;
  className?: string;
}) {
  const Icon = ICON_MAP[name] ?? BookOpen;
  return <Icon className={cn("w-5 h-5", className)} strokeWidth={1.85} />;
}

interface IconButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  label: string;
  shortcut?: string;
  active?: boolean;
  badgeDot?: boolean;
  tooltipSide?: "right" | "bottom" | "top";
  size?: "sm" | "md";
  children: ReactNode;
}

export function IconButton({
  label,
  shortcut,
  active = false,
  badgeDot = false,
  tooltipSide = "bottom",
  size = "md",
  className,
  children,
  ...rest
}: IconButtonProps) {
  const tooltipPos =
    tooltipSide === "right"
      ? "left-full ml-2.5 top-1/2 -translate-y-1/2"
      : tooltipSide === "top"
        ? "bottom-full mb-2 left-1/2 -translate-x-1/2"
        : "top-full mt-2 left-1/2 -translate-x-1/2";

  return (
    <button
      type="button"
      aria-label={label}
      title={shortcut ? `${label} (${shortcut})` : label}
      className={cn(
        "group relative inline-flex items-center justify-center rounded-lg border transition-all duration-150 cursor-pointer select-none focus:outline-none focus-visible:ring-2 focus-visible:ring-teal-500/60",
        size === "sm" ? "h-8 w-8" : "h-9 w-9",
        active
          ? "bg-teal-600/12 text-teal-700 border-teal-600/30 dark:bg-teal-400/15 dark:text-teal-300 dark:border-teal-400/35"
          : "bg-transparent border-transparent text-[var(--ink-secondary)] hover:bg-[var(--surface-subtle)] hover:text-[var(--ink-primary)] hover:border-[var(--border-hairline)]",
        "disabled:opacity-45 disabled:cursor-not-allowed",
        className
      )}
      {...rest}
    >
      {children}
      {badgeDot && (
        <span className="absolute top-1.5 right-1.5 h-2 w-2 rounded-full bg-emerald-500 ring-2 ring-[var(--surface)]" />
      )}
      <span
        role="tooltip"
        className={cn(
          "pointer-events-none absolute z-50 whitespace-nowrap rounded-md bg-slate-900 px-2 py-1 text-[11px] font-medium text-white shadow-md opacity-0 scale-95 transition-all duration-150 group-hover:opacity-100 group-hover:scale-100 dark:bg-slate-800 dark:border dark:border-slate-700",
          tooltipPos
        )}
      >
        {label}
        {shortcut && (
          <span className="ml-1.5 font-mono text-[10px] text-slate-400">
            {shortcut}
          </span>
        )}
      </span>
    </button>
  );
}
