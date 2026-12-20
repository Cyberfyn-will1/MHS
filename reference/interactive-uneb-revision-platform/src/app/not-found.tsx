import Link from "next/link";
import { ArrowLeft, GraduationCap } from "lucide-react";

export default function NotFound() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-[var(--canvas)] px-4 text-center">
      <div className="max-w-sm space-y-4 rounded-2xl border border-[var(--border-hairline)] bg-[var(--surface)] p-8 shadow-sm">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-teal-600/12 text-teal-700 dark:bg-teal-400/15 dark:text-teal-300">
          <GraduationCap className="h-6 w-6" />
        </div>
        <div className="space-y-1">
          <p className="font-mono text-xs font-semibold uppercase tracking-wider text-[var(--ink-muted)]">
            404 · Subject Not Found
          </p>
          <h1 className="text-lg font-bold text-[var(--ink-primary)]">
            This revision page doesn&apos;t exist
          </h1>
          <p className="text-xs text-[var(--ink-secondary)] leading-relaxed">
            Return to the UNEB S1–S6 Revision Hub to pick any O-Level or A-Level subject.
          </p>
        </div>
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 rounded-xl bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-600 transition dark:bg-teal-500 dark:text-slate-950"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Revision Hub
        </Link>
      </div>
    </div>
  );
}
