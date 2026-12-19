import { Link } from "wouter";
import { ArrowUpRight } from "lucide-react";
import { Panel, panelLink, SectionEmpty, SectionError, Skeleton } from "./section";
import { useQueue, type QueuePage } from "./use-desk";

function Row({ label, href, data, cta }: { label: string; href: string; data?: QueuePage; cta: string }) {
  if (!data || data.total === 0) return null;
  const more = data.total - Math.min(data.items.length, 3);
  return (
    <li className="border-b border-[var(--lp-line)] last:border-b-0">
      <Link href={href} className="lp-focus group grid grid-cols-[3rem_1fr_auto] items-start gap-x-3 py-3.5">
        <span className="lp-mono lp-tab text-[26px] leading-none text-[var(--lp-green)]">{data.total}</span>
        <span className="min-w-0">
          <span className="block text-[15px] font-medium text-[var(--lp-ink)]">{label}</span>
          <span className="mt-1 block text-[13px] leading-relaxed text-[var(--lp-muted)]">
            {data.items.slice(0, 3).map((c) => (c.jobTitle ? `${c.name} (${c.jobTitle})` : c.name)).join(", ")}
            {more > 0 ? ` and ${more} more` : ""}
          </span>
        </span>
        <span className="flex items-center gap-1 pt-1 text-[13px] font-medium text-[var(--lp-green)]">
          <span className="sr-only">{cta}</span>
          <ArrowUpRight aria-hidden className="h-4 w-4 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 motion-reduce:transition-none" />
        </span>
      </Link>
    </li>
  );
}

export default function NeedsAttention() {
  const q = useQueue();
  const empty = !q.loading && !q.failed && (q.screening?.total ?? 0) === 0 && (!q.decide || q.review.total === 0);
  return (
    <Panel className="h-full" id="needs-you" title="Needs you">
      {q.loading ? <Skeleton />
        : q.failed ? <SectionError onRetry={q.retry} />
        : empty ? <SectionEmpty>Nothing is waiting for you. New applicants and finished interviews will show up here.</SectionEmpty>
        : (
          <ul>
            <Row label="New applicants to look at" href="/candidates" data={q.screening} cta="Open candidates" />
            {q.decide && <Row label="Waiting for a final decision" href="/reviews" data={q.review} cta="Open approvals" />}
          </ul>
        )}
    </Panel>
  );
}
