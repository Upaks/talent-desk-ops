import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";

export interface Funnel { applications: number; assessments: number; interviews: number; offers: number; hires: number; rejected: number; talentPool: number; rates?: Record<string, number> }
export interface JobPerf { id: string; title: string; status: string; department: string | null; applications: number; assessments: number; interviews: number; offers: number; hires: number; rejected: number }
export interface Hiring { averageDays: number | null; medianDays: number | null; totalHires: number; hires: { id: string; name: string; days: number; hiredAt: string }[] }
export interface Source { source: string; candidates: number; hires: number }
export interface InterviewRow { id: string; type: string; status: string; scheduledAt: string | null }

export const RANGES = [
  { v: "7", label: "7 days", long: "the last 7 days", days: 7 },
  { v: "30", label: "30 days", long: "the last 30 days", days: 30 },
  { v: "90", label: "90 days", long: "the last 90 days", days: 90 },
  { v: "365", label: "1 year", long: "the last year", days: 365 },
  { v: "all", label: "All time", long: "all time", days: null },
] as const;
export type RangeValue = (typeof RANGES)[number]["v"];
export const isRange = (v: unknown): v is RangeValue => RANGES.some((r) => r.v === v);
export const rangeInfo = (v: RangeValue) => RANGES.find((r) => r.v === v)!;

/** Shown to people who may see real offer numbers; everyone else gets an estimate from candidate stages (same rule as the server). */
export const canSeeOffers = (role?: string) => ["admin", "ceo", "coo", "director"].includes(role ?? "");

// no keepPreviousData: after a range or job change, old numbers must never sit under the new label
const opts = { staleTime: 60_000, retry: 2, retryDelay: 800 } as const;

export function useFunnel(range: string, jobId?: string | null) {
  return useQuery<Funnel>({ queryKey: [`/api/analytics/funnel?dateRange=${range}${jobId ? `&jobId=${jobId}` : ""}`], ...opts });
}
export const useJobPerformance = (range: string) => useQuery<JobPerf[]>({ queryKey: [`/api/analytics/job-performance?dateRange=${range}`], ...opts });
export const useSources = (range: string) => useQuery<Source[]>({ queryKey: [`/api/analytics/sources?dateRange=${range}`], ...opts });
export const useHiring = (enabled: boolean) => useQuery<Hiring>({ queryKey: ["/api/analytics/time-to-hire"], enabled, staleTime: 60_000, retry: 2, retryDelay: 800 });

export const INTERVIEW_CAP = 200;
/** Interviews whose time has already come, inside the period. Newest first, capped by the server at 200. */
export function useInterviewsInRange(range: RangeValue) {
  const url = useMemo(() => {
    const now = new Date();
    const days = rangeInfo(range).days;
    const p = new URLSearchParams({ limit: String(INTERVIEW_CAP), to: now.toISOString() });
    if (days) p.set("from", new Date(now.getTime() - days * 86_400_000).toISOString());
    return `/api/interviews?${p}`;
  }, [range]);
  return useQuery<InterviewRow[]>({ queryKey: [url], ...opts });
}

export const pct = (n: number, d: number) => (d > 0 ? Math.round((n / d) * 100) : null);
export const fmtPct = (n: number, d: number) => { const p = d > 0 ? (n / d) * 100 : null; return p === null ? "–" : `${p < 10 && p > 0 ? p.toFixed(1) : Math.round(p)}%`; };
export const nice = (s: string) => (s === "unknown" || !s ? "Not recorded" : s.replace(/_/g, " ").replace(/^\w/, (c) => c.toUpperCase()));
/** Below this many people a percentage says more about luck than about the process. */
export const MIN_SAMPLE = 5;
