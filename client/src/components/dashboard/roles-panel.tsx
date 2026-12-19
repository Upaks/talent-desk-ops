import { useQuery, keepPreviousData } from "@tanstack/react-query";
import { Link } from "wouter";
import { Panel, panelLink, RANGE_LABEL, SectionEmpty, SectionError, Skeleton } from "./section";

interface JobPerf { id: string; title: string; status: string; department: string | null; applications: number; interviews: number; offers: number; hires: number }

/** Open jobs, busiest first, with how far their applicants have got. */
export default function RolesPanel({ range }: { range: string }) {
  const q = useQuery<JobPerf[]>({ queryKey: [`/api/analytics/job-performance?dateRange=${range}`], staleTime: 60_000, placeholderData: keepPreviousData, retry: 2, retryDelay: 800 });
  const open = (q.data ?? []).filter((j) => j.status === "active").sort((a, b) => b.applications - a.applications);
  const shown = open;
  const max = Math.max(1, ...shown.map((j) => j.applications));
  return (
    <Panel id="roles" title="Open roles" aside={<Link href="/jobs" className={panelLink}>All jobs</Link>} className="h-full" scrollHeight="max-h-[340px]">
      {q.isLoading ? <Skeleton rows={4} />
        : q.isError ? <SectionError onRetry={() => void q.refetch()} error={q.error} />
        : shown.length === 0 ? <SectionEmpty>No open jobs yet. <Link href="/jobs" className={panelLink}>Go to job postings</Link></SectionEmpty>
        : (
          <div>
            <table className="w-full min-w-[460px] text-left text-[13px]">
              <caption className="sr-only">Applicants per open job, {RANGE_LABEL[range]}</caption>
              <thead>
                <tr className="text-[12px] text-[var(--lp-muted)] [&>th]:sticky [&>th]:top-0 [&>th]:bg-[var(--lp-card)]">
                  <th scope="col" className="py-2 pr-3 font-normal">Job</th>
                  <th scope="col" className="w-[28%] py-2 pr-3 font-normal">Applicants</th>
                  <th scope="col" className="py-2 pr-3 text-right font-normal">Interviewed</th>
                  <th scope="col" className="py-2 pr-3 text-right font-normal">Offered</th>
                  <th scope="col" className="py-2 text-right font-normal">Hired</th>
                </tr>
              </thead>
              <tbody>
                {shown.map((j) => (
                  <tr key={j.id} className="border-t border-[var(--lp-line)]">
                    <td className="max-w-[16rem] py-2.5 pr-3">
                      <span className="block truncate font-medium text-[var(--lp-ink)]">{j.title}</span>
                      {j.department && <span className="block truncate text-[12px] text-[var(--lp-muted)]">{j.department}</span>}
                    </td>
                    <td className="py-2.5 pr-3">
                      <span className="flex items-center gap-2">
                        <span aria-hidden className="h-[6px] flex-1 rounded-full bg-[rgba(22,20,15,0.07)]"><span className="block h-full rounded-full bg-[var(--lp-green)]" style={{ width: `${(j.applications / max) * 100}%` }} /></span>
                        <span className="lp-mono lp-tab w-7 text-right">{j.applications}</span>
                      </span>
                    </td>
                    <td className="lp-mono lp-tab py-2.5 pr-3 text-right">{j.interviews}</td>
                    <td className="lp-mono lp-tab py-2.5 pr-3 text-right">{j.offers}</td>
                    <td className="lp-mono lp-tab py-2.5 text-right">{j.hires}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
    </Panel>
  );
}
