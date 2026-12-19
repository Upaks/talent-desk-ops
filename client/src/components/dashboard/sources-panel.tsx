import { useQuery, keepPreviousData } from "@tanstack/react-query";
import { Panel, RANGE_LABEL, SectionEmpty, SectionError, Skeleton } from "./section";

interface Source { source: string; candidates: number; hires: number }

const label = (s: string) => (s === "unknown" ? "Not recorded" : s.charAt(0).toUpperCase() + s.slice(1).replace(/[_-]+/g, " "));

/** Where applicants came from. */
export default function SourcesPanel({ range }: { range: string }) {
  const q = useQuery<Source[]>({ queryKey: [`/api/analytics/sources?dateRange=${range}`], staleTime: 60_000, placeholderData: keepPreviousData, retry: 2, retryDelay: 800 });
  const rows = (q.data ?? []);
  const max = Math.max(1, ...rows.map((r) => r.candidates));
  return (
    <Panel id="sources" title="Where applicants come from" aside={<span className="text-[12px] text-[var(--lp-muted)]">{RANGE_LABEL[range]}</span>} className="h-full" scrollHeight="max-h-[300px]">
      {q.isLoading ? <Skeleton rows={4} />
        : q.isError ? <SectionError onRetry={() => void q.refetch()} error={q.error} />
        : rows.length === 0 ? <SectionEmpty>No applicants in this period.</SectionEmpty>
        : (
          <ul className="py-1">
            {rows.map((r) => (
              <li key={r.source} className="py-2">
                <div className="flex items-baseline justify-between gap-3 text-[13px]">
                  <span className="truncate text-[var(--lp-ink-2)]">{label(r.source)}</span>
                  <span className="lp-mono lp-tab shrink-0 text-[var(--lp-ink)]">{r.candidates}{r.hires > 0 && <span className="text-[var(--lp-muted)]"> · {r.hires} hired</span>}</span>
                </div>
                <div aria-hidden className="mt-1.5 h-[5px] rounded-full bg-[rgba(22,20,15,0.07)]"><div className="h-full rounded-full bg-[var(--lp-green)]" style={{ width: `${(r.candidates / max) * 100}%` }} /></div>
              </li>
            ))}
          </ul>
        )}
    </Panel>
  );
}
