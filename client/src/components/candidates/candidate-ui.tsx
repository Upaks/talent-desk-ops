import type { Candidate } from "@/types";
import { getStatusDisplay } from "@/lib/candidate-status";
import "@fontsource/geist-sans/400.css";
import "@fontsource/geist-sans/500.css";
import "@fontsource/geist-sans/600.css";
import "@fontsource/geist-mono/400.css";
import "@fontsource/geist-mono/500.css";
import "@fontsource/instrument-serif/400.css";
import "@/components/landing/landing.css";

export const initials = (name: string) => name.split(" ").filter(Boolean).slice(0, 2).map((n) => n[0]).join("").toUpperCase() || "?";

/** Stages grouped by what they mean for the recruiter; the colour says "where is this person", not "which of twelve labels". */
const TONE: Record<string, string> = {
  application_submitted: "bg-[var(--lp-muted)]",
  assessment_sent: "bg-[var(--lp-muted)]", assessment_completed: "bg-[var(--lp-muted)]",
  interview_1_sent: "bg-[var(--lp-green)]", interview_1_scheduled: "bg-[var(--lp-green)]", interview_1_completed: "bg-[var(--lp-green)]",
  interview_2_scheduled: "bg-[var(--lp-green)]", interview_2_completed: "bg-[var(--lp-green)]",
  offer_sent: "bg-[var(--lp-amber)]", offer_accepted: "bg-[var(--lp-green)]",
  talent_pool: "bg-[var(--lp-amber)]", rejected: "bg-[var(--lp-signal)]",
};

export function StagePill({ status }: { status: string }) {
  return (
    <span className="inline-flex items-center gap-2 text-[13px] text-[var(--lp-ink-2)]">
      <span aria-hidden className={`h-[7px] w-[7px] shrink-0 rounded-full ${TONE[status] ?? "bg-[var(--lp-muted)]"}`} />
      {getStatusDisplay(status).label}
    </span>
  );
}

export function Avatar({ name, size = 36 }: { name: string; size?: number }) {
  return (
    <span aria-hidden style={{ width: size, height: size, fontSize: size * 0.36 }} className="lp-mono flex shrink-0 items-center justify-center rounded-full bg-[var(--lp-green-soft)] text-[var(--lp-green)]">
      {initials(name)}
    </span>
  );
}

/** Job match as a short bar and a number. */
export function Match({ value, wide }: { value?: number | null; wide?: boolean }) {
  if (value == null) return <span className="text-[13px] text-[var(--lp-muted)]">Not scored</span>;
  return (
    <span className="flex items-center gap-2" title={`Job match ${value}%`}>
      <span aria-hidden className={`h-[5px] rounded-full bg-[rgba(22,20,15,0.08)] ${wide ? "w-full" : "w-16"}`}><span className="block h-full rounded-full bg-[var(--lp-green)]" style={{ width: `${Math.max(0, Math.min(100, value))}%` }} /></span>
      <span className="lp-mono lp-tab w-9 text-right text-[13px] text-[var(--lp-ink)]">{value}%</span>
    </span>
  );
}

export type ListCandidate = Pick<Candidate, "id" | "name" | "email" | "status" | "createdAt"> & Partial<Candidate>;
