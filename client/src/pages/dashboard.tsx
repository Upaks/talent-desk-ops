import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { format } from "date-fns";
import { Plus } from "lucide-react";
import { useAuth } from "@/hooks/use-auth";
import AppShell from "@/components/layout/app-shell";
import NotificationBell from "@/components/notifications/notification-bell";
import HiringIntakeForm from "@/components/jobs/hiring-intake-form";
import ActivityFeed, { type ActivityItem } from "@/components/dashboard/activity-feed";
import NeedsAttention from "@/components/dashboard/needs-attention";
import TodaysSchedule from "@/components/dashboard/todays-schedule";
import PipelinePanel from "@/components/dashboard/pipeline-strip";
import KpiBand from "@/components/dashboard/kpi-band";
import RolesPanel from "@/components/dashboard/roles-panel";
import SourcesPanel from "@/components/dashboard/sources-panel";
import { Panel, SectionError, Skeleton } from "@/components/dashboard/section";
import { useQueue, useToday } from "@/components/dashboard/use-desk";
import type { Stats } from "@/components/dashboard/kpi-band";

function greeting(): string {
  const h = new Date().getHours();
  return h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening";
}
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** Says, in one sentence, what is waiting; built only from the numbers shown below it. */
function Summary() {
  const queue = useQueue();
  const day = useToday();
  if (queue.loading || day.loading) return <span>Checking what is waiting for you…</span>;
  if (queue.failed && day.failed) return null;
  const parts: string[] = [];
  if (day.today.length > 0) parts.push(`${plural(day.today.length, "interview", "interviews")} today`);
  if ((queue.screening?.total ?? 0) > 0) parts.push(`${plural(queue.screening!.total, "new applicant", "new applicants")} to look at`);
  if (queue.decide && queue.review.total > 0) parts.push(`${queue.review.total} waiting for a final decision`);
  if (parts.length === 0) return <span>Nothing is waiting for you today.</span>;
  const text = parts.length === 1 ? parts[0] : `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}`;
  return <span>{text.charAt(0).toUpperCase() + text.slice(1)}.</span>;
}

/** Only shows when the background worker (emails, reminders, workflows) needs someone's attention. */
function SystemNote() {
  const { user } = useAuth();
  const manager = ["admin", "ceo", "coo"].includes(user?.role ?? "");
  const { data } = useQuery<{ alive: boolean; failedMessages: number; overdueWorkflowRuns: number }>({
    queryKey: ["/api/system/worker"], enabled: manager, staleTime: 0, refetchInterval: 60_000, retry: false,
  });
  if (!manager || !data) return null;
  const issues: string[] = [];
  if (!data.alive) issues.push("Background tasks are not running, so emails, reminders and workflows are paused until the worker is started.");
  if (data.failedMessages > 0) issues.push(`${plural(data.failedMessages, "message", "messages")} could not be sent.`);
  if (data.overdueWorkflowRuns > 0) issues.push(`${plural(data.overdueWorkflowRuns, "workflow run is", "workflow runs are")} overdue.`);
  if (issues.length === 0) return null;
  return (
    <div role="status" className="mb-5 border-l-[3px] border-[var(--lp-signal)] bg-[var(--lp-card)] px-4 py-3 text-[14px] leading-relaxed text-[var(--lp-ink-2)]">
      {issues.map((t) => <p key={t}>{t}</p>)}
    </div>
  );
}

const RANGES = [
  { v: "7", label: "7 days" },
  { v: "30", label: "30 days" },
  { v: "90", label: "90 days" },
  { v: "all", label: "All time" },
] as const;

export default function Dashboard() {
  const { user } = useAuth();
  const canReview = ["admin", "ceo", "coo", "director"].includes(user?.role ?? "");
  const canCreateJob = ["admin", "ceo", "coo", "director", "projectManager"].includes(user?.role ?? "");
  const [hiringFormOpen, setHiringFormOpen] = useState(false);
  const [range, setRange] = useState<(typeof RANGES)[number]["v"]>("30");
  const first = user?.fullName?.split(" ")[0] ?? "";

  const { data, isLoading, isError, refetch } = useQuery<{
    stats: Stats;
    recentActivity: ActivityItem[];
  }>({ queryKey: ["/api/analytics/dashboard"], staleTime: 0, refetchOnWindowFocus: true, refetchInterval: 60_000 });

  return (
    <AppShell>
      <div className="mx-auto w-full max-w-[1400px] px-4 pb-14 pt-5 sm:px-6 lg:px-8">
        <header className="mb-5 flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
          <div className="min-w-0">
            <h1 className="lp-serif text-[34px] leading-none text-[var(--lp-ink)]">Dashboard</h1>
            <p className="mt-2 text-[14px] text-[var(--lp-ink-2)]" aria-live="polite">
              <span className="lp-mono text-[12px] text-[var(--lp-muted)]">{format(new Date(), "EEE d MMM")}</span>
              <span aria-hidden className="mx-2 text-[var(--lp-line-strong)]">|</span>
              {greeting()}{first ? `, ${first}` : ""}. <Summary />
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <div role="group" aria-label="Time period for the numbers below" className="flex rounded-[3px] border border-[var(--lp-line-strong)] bg-[var(--lp-card)] p-0.5 text-[13px]">
              {RANGES.map((r) => (
                <button
                  key={r.v}
                  type="button"
                  aria-pressed={range === r.v}
                  onClick={() => setRange(r.v)}
                  className={`lp-focus rounded-[2px] px-3 py-1.5 transition-colors ${range === r.v ? "bg-[var(--lp-ink)] text-[var(--lp-paper)]" : "text-[var(--lp-muted)] hover:text-[var(--lp-ink)]"}`}
                >
                  {r.label}
                </button>
              ))}
            </div>
            <NotificationBell />
            {canCreateJob && (
              <button
                type="button"
                onClick={() => setHiringFormOpen(true)}
                className="lp-focus inline-flex h-10 items-center gap-1.5 rounded-[3px] bg-[var(--lp-green)] px-4 text-[14px] font-medium text-[var(--lp-paper)] transition-colors hover:bg-[#173d2f]"
              >
                <Plus aria-hidden className="h-4 w-4" />New hiring request
              </button>
            )}
          </div>
        </header>

        <SystemNote />

        <KpiBand range={range} stats={data?.stats} canReview={canReview} />

        <div className="mt-4 grid gap-4 lg:grid-cols-12">
          <div className="lg:col-span-7"><PipelinePanel range={range} /></div>
          <div className="lg:col-span-5"><NeedsAttention /></div>
          <div className="lg:col-span-7"><RolesPanel range={range} /></div>
          <div className="lg:col-span-5"><TodaysSchedule /></div>
          <div className="lg:col-span-5"><SourcesPanel range={range} /></div>
          <div className="lg:col-span-7">
            <Panel id="activity" title="Recent activity" className="h-full" scrollHeight="max-h-[300px]">
              {isError ? <SectionError onRetry={() => void refetch()} />
                : isLoading ? <Skeleton rows={5} />
                : <ActivityFeed activities={data?.recentActivity ?? []} />}
            </Panel>
          </div>
        </div>
      </div>

      <HiringIntakeForm open={hiringFormOpen} onOpenChange={setHiringFormOpen} />
    </AppShell>
  );
}
