import { Link } from "wouter";
import { format } from "date-fns";
import { Panel, panelLink, SectionEmpty, SectionError, Skeleton } from "./section";
import { useToday } from "./use-desk";

const TYPE: Record<string, string> = { phone: "Phone", video: "Video", onsite: "On site" };

export default function TodaysSchedule() {
  const { today, tomorrow, loading, failed, retry } = useToday();
  const nextId = today.find((i) => new Date(i.scheduledAt!).getTime() > Date.now())?.id;
  return (
    <Panel className="h-full" scrollHeight="max-h-[340px]"
      id="today"
      title="Today's interviews"
      aside={<Link href="/interviews" className={panelLink}>All interviews</Link>}
    >
      {loading ? <Skeleton />
        : failed ? <SectionError onRetry={retry} />
        : today.length === 0 ? (
          <SectionEmpty>
            No interviews left today.{tomorrow > 0 ? ` ${tomorrow} ${tomorrow === 1 ? "is" : "are"} booked for tomorrow.` : ""}
          </SectionEmpty>
        ) : (
          <>
            <ol className="relative my-2 ml-[4.5rem] border-l border-[var(--lp-line-strong)]">
              {today.map((i) => {
                const next = i.id === nextId;
                return (
                  <li key={i.id} className="relative py-3 pl-5">
                    <time dateTime={i.scheduledAt!} className="lp-mono lp-tab absolute -left-[4.5rem] top-[14px] w-[3.75rem] text-right text-[13px] text-[var(--lp-ink-2)]">
                      {format(new Date(i.scheduledAt!), "h:mm a")}
                    </time>
                    <span aria-hidden className={`absolute -left-[5px] top-[18px] h-[9px] w-[9px] rounded-full border ${next ? "border-[var(--lp-green)] bg-[var(--lp-green)]" : "border-[var(--lp-line-strong)] bg-[var(--lp-paper)]"}`} />
                    <p className="flex flex-wrap items-baseline gap-x-2 text-[15px]">
                      <span className="font-medium text-[var(--lp-ink)]">{i.candidateName ?? "Candidate"}</span>
                      <span className="text-[13px] text-[var(--lp-muted)]">{TYPE[i.type] ?? i.type} interview</span>
                      {next && <span className="rounded-[2px] bg-[var(--lp-green-soft)] px-1.5 py-0.5 text-[12px] font-medium text-[var(--lp-green)]">Up next</span>}
                    </p>
                  </li>
                );
              })}
            </ol>
            {tomorrow > 0 && <p className="mt-2 text-[13px] text-[var(--lp-muted)]">{tomorrow} more tomorrow.</p>}
          </>
        )}
    </Panel>
  );
}
