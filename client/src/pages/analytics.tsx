import { useEffect, useState } from "react";
import { X } from "lucide-react";
import AppShell from "@/components/layout/app-shell";
import NotificationBell from "@/components/notifications/notification-bell";
import { useAuth } from "@/hooks/use-auth";
import { RANGES, canSeeOffers, isRange, useFunnel, useHiring, useJobPerformance, useSources, type RangeValue } from "@/components/analytics/analytics-data";
import { Pipeline, Summary } from "@/components/analytics/summary-and-pipeline";
import { Interviews, Pace } from "@/components/analytics/pace-and-interviews";
import { JobsTable, Sources, TimeToHire } from "@/components/analytics/jobs-sources-hiring";
import { Section } from "@/components/dashboard/section";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const initial = () => {
  const p = new URLSearchParams(window.location.search);
  const r = p.get("range"), j = p.get("job");
  return { range: (isRange(r) ? r : "30") as RangeValue, job: j && UUID.test(j) ? j : null };
};

const NOTES: [string, string][] = [
  ["Who is counted", "Everyone who applied during the period you pick. The pipeline, summary and outcomes follow that same group of people, so the numbers always line up."],
  ["Reached a step", "A person counts at a step if they are at or past it, or have a matching record such as an interview. Someone hired counts at every step before it."],
  ["Offers", "Directors and above see real offers. For everyone else offers are estimated from candidate stages, and the page says so wherever it matters."],
  ["Percentages", "Shares are shown only when there are enough people behind them (at least 5), so a single person does not look like a trend."],
  ["Time to hire", "Days from applying to accepting the offer, for every accepted offer ever made. It is not changed by the period or job filters, so its count of hires can differ from the Hired figure above, which counts only people who applied in the period."],
  ["Interviews", "Interviews scheduled inside the period, up to today, newest 200. Completion rate is completed out of those that went ahead (completed plus no show)."],
  ["What is not here", "Interview scores and feedback are not summarised yet, and there is no per-day applications chart, because the page only shows figures it can work out exactly."],
];

export default function Analytics() {
  const { user } = useAuth();
  const [{ range, job }, setView] = useState(initial);
  const hiringAllowed = canSeeOffers(user?.role);
  const offersEstimated = !hiringAllowed;

  useEffect(() => {
    const p = new URLSearchParams();
    if (range !== "30") p.set("range", range);
    if (job) p.set("job", job);
    const s = p.toString();
    window.history.replaceState(window.history.state, "", `${window.location.pathname}${s ? `?${s}` : ""}${window.location.hash}`);
  }, [range, job]);

  const funnel = useFunnel(range, job);
  const jobs = useJobPerformance(range);
  const allJobs = useJobPerformance("all");
  const sources = useSources(range);
  const hiring = useHiring(hiringAllowed);

  const focused = job ? (allJobs.data ?? jobs.data)?.find((j) => j.id === job) : undefined;
  const scope = job ? focused?.title ?? "One job" : "All jobs";
  const days = RANGES.find((r) => r.v === range)!.days;
  const paceWeek = days && funnel.data ? (funnel.data.applications / days) * 7 : null;
  const setRange = (r: RangeValue) => setView((v) => ({ ...v, range: r }));
  const setJob = (j: string | null) => setView((v) => ({ ...v, job: j }));
  const jobOptions = [...(allJobs.data ?? [])].sort((a, b) => a.title.localeCompare(b.title));

  return (
    <AppShell>
      <div className="mx-auto w-full max-w-[1180px] px-4 pb-14 pt-5 sm:px-6 lg:px-8">
        <header className="mb-5 flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
          <div className="min-w-0">
            <h1 className="lp-serif text-[34px] leading-none text-[var(--lp-ink)]">Analytics</h1>
            <p className="mt-2 max-w-[62ch] text-[14px] leading-relaxed text-[var(--lp-muted)]">How hiring is going: who applies, how far they get, where they stop and how long it takes. Every figure is worked out from your real applications and interviews.</p>
          </div>
          <NotificationBell />
        </header>

        <div className="z-10 -mx-4 sm:sticky sm:top-0 mb-6 flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-[var(--lp-line)] bg-[var(--lp-paper)] px-4 py-2.5 sm:-mx-6 sm:px-6 lg:-mx-8 lg:px-8">
          <div role="group" aria-label="Time period" className="flex overflow-hidden rounded-[3px] border border-[var(--lp-line-strong)]">
            {RANGES.map((r) => (
              <button key={r.v} type="button" aria-pressed={range === r.v} onClick={() => setRange(r.v)}
                className={`lp-focus h-9 px-3 text-[13px] font-medium transition-colors ${range === r.v ? "bg-[var(--lp-ink)] text-[var(--lp-paper)]" : "bg-[var(--lp-card)] text-[var(--lp-ink-2)] hover:bg-[var(--lp-paper-2)]"} [&:not(:first-child)]:border-l [&:not(:first-child)]:border-[var(--lp-line)]`}>
                {r.label}
              </button>
            ))}
          </div>
          <div className="flex min-w-0 items-center gap-2">
            <label htmlFor="an-job" className="text-[13px] text-[var(--lp-muted)]">Job</label>
            <select id="an-job" value={job ?? ""} onChange={(e) => setJob(e.target.value || null)} className="lp-focus h-9 min-w-0 max-w-[16rem] rounded-[3px] border border-[var(--lp-line-strong)] bg-[var(--lp-card)] px-2 text-[13px] text-[var(--lp-ink)]">
              <option value="">All jobs</option>
              {jobOptions.map((j) => <option key={j.id} value={j.id}>{j.title}</option>)}
              {job && !jobOptions.some((j) => j.id === job) && <option value={job}>Selected job</option>}
            </select>
            {job && <button type="button" onClick={() => setJob(null)} className="lp-focus inline-flex h-9 items-center gap-1 rounded-[3px] px-2 text-[13px] text-[var(--lp-green)] hover:bg-[var(--lp-green-soft)]"><X aria-hidden className="h-3.5 w-3.5" />Clear</button>}
          </div>
          <p className="ml-auto text-[12px] text-[var(--lp-muted)]">{job ? "The job filter applies to the summary, pipeline and pace." : "Period applies to everything except time to hire."}</p>
        </div>

        <div className="space-y-9">
          <div className="space-y-4">
            <Summary q={funnel} paceWeek={paceWeek} range={range} offersEstimated={offersEstimated} scope={scope} />
            <Pipeline q={funnel} range={range} offersEstimated={offersEstimated} scope={scope} />
          </div>

          <Section id="sec-trends" title="Pace and interviews">
            <div className="space-y-4">
              <Pace jobId={job} scope={scope} />
              <Interviews range={range} />
            </div>
          </Section>

          <Section id="sec-jobs" title="Jobs and sources">
            <div className="space-y-4">
              <JobsTable q={jobs} range={range} offersEstimated={offersEstimated} focusId={job} onFocus={setJob} />
              <div className="grid gap-4 lg:grid-cols-2">
                <Sources q={sources} range={range} />
                <TimeToHire q={hiring} allowed={hiringAllowed} />
              </div>
            </div>
          </Section>

          <details className="rounded-[4px] border border-[var(--lp-line)] bg-[var(--lp-card)] px-4 py-3 text-[14px]">
            <summary className="lp-focus cursor-pointer rounded-[2px] font-medium text-[var(--lp-ink)]">How these numbers are worked out</summary>
            <dl className="mt-3 grid gap-x-8 gap-y-3 sm:grid-cols-2">
              {NOTES.map(([k, v]) => <div key={k}><dt className="font-medium text-[var(--lp-ink)]">{k}</dt><dd className="mt-0.5 text-[13px] leading-relaxed text-[var(--lp-muted)]">{v}</dd></div>)}
            </dl>
          </details>
        </div>
      </div>
    </AppShell>
  );
}
