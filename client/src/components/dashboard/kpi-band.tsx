import { Link } from "wouter";
import { RANGE_LABEL } from "./section";
import { useFunnel } from "./pipeline-strip";

export interface Stats { activeJobs: number; totalCandidates: number; scheduledInterviews: number; offersSent: number }

/** The headline numbers in one band. A 1px gap over a line-coloured background draws the dividers at every width. */
export default function KpiBand({ range, stats, canReview }: { range: string; stats?: Stats; canReview: boolean }) {
  const f = useFunnel(range).data;
  const period = RANGE_LABEL[range];
  const tiles: { label: string; value?: number; note: string; href?: string }[] = [
    { label: "Open jobs", value: stats?.activeJobs, note: "accepting applications", href: "/jobs" },
    { label: "Candidates", value: stats?.totalCandidates, note: "in the workspace", href: "/candidates" },
    { label: "New applications", value: f?.applications, note: period },
    { label: "Interviews booked", value: stats?.scheduledInterviews, note: "still to happen", href: "/interviews" },
    { label: "Offers sent", value: stats?.offersSent, note: "so far", href: canReview ? "/reviews" : undefined },
    { label: "Hired", value: f?.hires, note: period },
  ];
  return (
    <ul className="grid grid-cols-2 gap-px overflow-hidden rounded-[4px] border border-[var(--lp-line)] bg-[var(--lp-line)] sm:grid-cols-3 xl:grid-cols-6">
      {tiles.map((t) => {
        const body = (
          <>
            <p className="text-[13px] text-[var(--lp-muted)]">{t.label}</p>
            <p className="lp-serif lp-tab mt-2 text-[44px] leading-none text-[var(--lp-ink)]">
              {t.value === undefined
                ? <span aria-label="Loading" className="inline-block h-9 w-12 animate-pulse rounded-[2px] bg-[rgba(22,20,15,0.08)] align-middle motion-reduce:animate-none" />
                : t.value}
            </p>
            <p className="mt-2 text-[12px] text-[var(--lp-muted)]">{t.note}</p>
          </>
        );
        return (
          <li key={t.label} className="bg-[var(--lp-card)]">
            {t.href
              ? <Link href={t.href} className="lp-focus block h-full p-4 transition-colors hover:bg-[var(--lp-paper)]">{body}</Link>
              : <div className="h-full p-4">{body}</div>}
          </li>
        );
      })}
    </ul>
  );
}
