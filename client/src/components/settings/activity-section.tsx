import { useState } from "react";
import { useInfiniteQuery } from "@tanstack/react-query";
import { format, formatDistanceToNow, isToday, isYesterday } from "date-fns";
import { Loader2 } from "lucide-react";
import { apiJson } from "@/lib/api";
import { btnOutline } from "@/components/jobs/jobs-ui";
import { SectionHead } from "./settings-ui";

interface Item { id: string; text: string; group: string; at: string }
interface Page { items: Item[]; next: string | null }

const GROUPS = [
  { key: "all", label: "Everything" }, { key: "people", label: "Candidates" }, { key: "hiring", label: "Jobs and interviews" },
  { key: "emails", label: "Emails" }, { key: "access", label: "Team and access" }, { key: "connections", label: "Connections" },
] as const;

const dayLabel = (d: Date) => (isToday(d) ? "Today" : isYesterday(d) ? "Yesterday" : format(d, "EEEE d MMMM yyyy"));

/** What happened in the workspace, newest first. Admin, CEO and COO only. */
export default function ActivitySection() {
  const [group, setGroup] = useState<string>("all");
  const q = useInfiniteQuery<Page>({
    queryKey: ["/api/activity", group],
    queryFn: ({ pageParam }) => apiJson<Page>("GET", `/api/activity?group=${group}&limit=30${pageParam ? `&before=${pageParam}` : ""}`),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.next,
    staleTime: 0,
  });
  const items = q.data?.pages.flatMap((p) => p.items) ?? [];
  const days: { label: string; rows: Item[] }[] = [];
  for (const it of items) {
    const label = dayLabel(new Date(it.at));
    const last = days[days.length - 1];
    if (last && last.label === label) last.rows.push(it); else days.push({ label, rows: [it] });
  }
  const forbidden = (q.error as { status?: number } | null)?.status === 403;

  return (
    <section aria-labelledby="set-activity">
      <SectionHead id="set-activity" title="Activity" desc="Who did what in your workspace. Only Admin, CEO and COO can see this. It shows what happened, never the contents of candidates' details." />
      <div role="group" aria-label="Show" className="mt-5 flex flex-wrap gap-1.5">
        {GROUPS.map((g) => (
          <button key={g.key} type="button" aria-pressed={group === g.key} onClick={() => setGroup(g.key)}
            className={`lp-focus rounded-[3px] border px-3 py-1.5 text-[13.5px] transition-colors ${group === g.key ? "border-[var(--lp-ink)] bg-[var(--lp-ink)] text-[var(--lp-paper)]" : "border-[var(--lp-line-strong)] bg-[var(--lp-card)] text-[var(--lp-ink-2)] hover:border-[var(--lp-ink)]"}`}>{g.label}</button>
        ))}
      </div>

      {q.isLoading ? <div className="flex justify-center py-16"><Loader2 aria-label="Loading" className="h-6 w-6 animate-spin text-[var(--lp-muted)]" /></div>
        : q.isError && !q.data ? (
          <p role="alert" className="py-6 text-[14px] text-[var(--lp-signal)]">
            {forbidden ? "Only Admin, CEO and COO can see the activity log." : "The activity log could not be loaded."}{" "}
            {!forbidden && <button type="button" className="lp-focus lp-link font-medium" onClick={() => q.refetch()}>Try again</button>}
          </p>
        ) : items.length === 0 ? (
          <p className="py-12 text-[14px] text-[var(--lp-muted)]">{group === "all" ? "Nothing has happened here yet. As your team works, it shows up in this list." : "Nothing in this category yet."}</p>
        ) : (
          <div className="mt-6">
            {days.map((d) => (
              <div key={d.label} className="mb-6">
                <h3 className="mb-1 text-[13px] font-medium text-[var(--lp-muted)]">{d.label}</h3>
                <ul className="border-t border-[var(--lp-line)]">
                  {d.rows.map((it) => (
                    <li key={it.id} className="flex items-baseline justify-between gap-4 border-b border-[var(--lp-line)] py-3">
                      <span className="min-w-0 text-[14.5px] text-[var(--lp-ink)]">{it.text}</span>
                      <time dateTime={it.at} title={format(new Date(it.at), "d MMM yyyy, HH:mm")} className="lp-mono shrink-0 text-[12px] text-[var(--lp-muted)]">
                        {isToday(new Date(it.at)) ? formatDistanceToNow(new Date(it.at), { addSuffix: true }) : format(new Date(it.at), "HH:mm")}
                      </time>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
            {q.hasNextPage && (
              <button type="button" className={btnOutline} disabled={q.isFetchingNextPage} onClick={() => q.fetchNextPage()}>
                {q.isFetchingNextPage && <Loader2 aria-hidden className="h-4 w-4 animate-spin" />}Show older activity
              </button>
            )}
            {q.isFetchNextPageError && <p role="alert" className="mt-3 text-[13.5px] text-[var(--lp-signal)]">Older activity could not be loaded. Try again.</p>}
          </div>
        )}
    </section>
  );
}
