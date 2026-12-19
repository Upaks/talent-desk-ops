import { useEffect, useState } from "react";
import { useQuery, keepPreviousData } from "@tanstack/react-query";
import { Link } from "wouter";
import { Panel, panelLink, RANGE_LABEL, SectionError, Skeleton } from "./section";

export interface Funnel {
  applications: number; assessments: number; interviews: number; offers: number; hires: number;
  rejected: number; talentPool: number; dateRange: string;
}

export function useFunnel(range: string) {
  return useQuery<Funnel>({ queryKey: [`/api/analytics/funnel?dateRange=${range}`], staleTime: 60_000, placeholderData: keepPreviousData, retry: 2, retryDelay: 800 });
}

/** How many people reached each step: one bar per step, scaled to everyone who applied. */
export default function PipelinePanel({ range }: { range: string }) {
  const q = useFunnel(range);
  const [grown, setGrown] = useState(false);
  useEffect(() => { const id = requestAnimationFrame(() => setGrown(true)); return () => cancelAnimationFrame(id); }, []);
  const d = q.data;
  const steps = d ? [
    { label: "Applied", n: d.applications },
    { label: "Assessed", n: d.assessments },
    { label: "Interviewed", n: d.interviews },
    { label: "Offered", n: d.offers },
    { label: "Hired", n: d.hires },
  ] : [];
  const top = d?.applications ?? 0;

  return (
    <Panel id="pipeline" title="Hiring pipeline" aside={<span className="text-[12px] text-[var(--lp-muted)]">People who applied in the {RANGE_LABEL[range]}</span>} className="h-full">
      {q.isLoading ? <Skeleton rows={5} />
        : q.isError ? <SectionError onRetry={() => void q.refetch()} error={q.error} />
        : top === 0 ? (
          <p className="py-6 text-[14px] leading-relaxed text-[var(--lp-muted)]">
            No one applied in this period. Once candidates apply to an open job, you will see how far they get.{" "}
            <Link href="/jobs" className={panelLink}>Open job postings</Link>
          </p>
        ) : (
          <>
            <ol className="py-2">
              {steps.map((s, i) => {
                const pct = Math.round((s.n / top) * 100);
                const prev = i > 0 ? steps[i - 1].n : 0;
                const conv = i > 0 && prev > 0 ? Math.round((s.n / prev) * 100) : null;
                return (
                  <li key={s.label} className="grid grid-cols-[5.5rem_1fr_2.75rem] items-center gap-x-3 py-[9px] sm:grid-cols-[6.5rem_1fr_3rem_9.5rem]">
                    <span className="text-[13px] text-[var(--lp-ink-2)]">{s.label}</span>
                    <span aria-hidden className="relative h-[22px] rounded-[2px] bg-[rgba(22,20,15,0.06)]">
                      <span
                        className="absolute inset-y-0 left-0 rounded-[2px] bg-[var(--lp-green)] transition-[width] duration-700 ease-[cubic-bezier(.22,1,.36,1)] motion-reduce:transition-none"
                        style={{ width: grown ? `${s.n === 0 ? 0 : Math.max(pct, 1.5)}%` : "0%", opacity: 1 - i * 0.14, transitionDelay: `${i * 80}ms` }}
                      />
                    </span>
                    <span className="lp-mono lp-tab text-right text-[15px] font-medium text-[var(--lp-ink)]">{s.n}</span>
                    <span className="lp-mono hidden whitespace-nowrap text-right text-[12px] text-[var(--lp-muted)] sm:block">
                      {conv === null ? (i === 0 ? "" : "–") : `${conv}% of ${steps[i - 1].label.toLowerCase()}`}
                    </span>
                  </li>
                );
              })}
            </ol>
            <p className="border-t border-[var(--lp-line)] py-3 text-[13px] text-[var(--lp-muted)]">
              <span className="lp-tab">{d!.rejected}</span> not moving forward · <span className="lp-tab">{d!.talentPool}</span> kept in the talent pool.{" "}
              <Link href="/analytics" className={panelLink}>Full analytics</Link>
            </p>
          </>
        )}
    </Panel>
  );
}
