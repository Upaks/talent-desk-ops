import { useMemo, useState } from "react";
import { ArrowDown, Crosshair } from "lucide-react";
import { Panel, SectionError, SectionEmpty, Skeleton } from "@/components/dashboard/section";
import { Columns, HBar, type Col } from "./charts";
import { fmtPct, MIN_SAMPLE, nice, rangeInfo, type Hiring, type JobPerf, type RangeValue, type Source } from "./analytics-data";

type Q<T> = { data?: T; isLoading: boolean; isError: boolean; error: unknown; refetch: () => unknown };
type SortKey = "applications" | "interviews" | "hires" | "rate";

export function JobsTable({ q, range, offersEstimated, focusId, onFocus }: { q: Q<JobPerf[]>; range: RangeValue; offersEstimated: boolean; focusId: string | null; onFocus: (id: string | null) => void }) {
  const [sort, setSort] = useState<SortKey>("applications");
  const [openOnly, setOpenOnly] = useState(false);
  const [all, setAll] = useState(false);
  const rate = (j: JobPerf) => (j.applications >= MIN_SAMPLE ? j.hires / j.applications : -1);
  const rows = useMemo(() => {
    const list = (q.data ?? []).filter((j) => !openOnly || j.status === "active");
    return [...list].sort((a, b) => (sort === "rate" ? rate(b) - rate(a) : b[sort] - a[sort]) || a.title.localeCompare(b.title));
  }, [q.data, sort, openOnly]);
  const shown = all ? rows : rows.slice(0, 8);
  const max = Math.max(1, ...rows.map((j) => j.applications));
  const th = (k: SortKey, label: string) => (
    <th scope="col" aria-sort={sort === k ? "descending" : "none"} className="px-2 py-2 text-right font-medium">
      <button type="button" onClick={() => setSort(k)} className={`lp-focus inline-flex items-center gap-1 rounded-[2px] ${sort === k ? "text-[var(--lp-ink)]" : "text-[var(--lp-muted)] hover:text-[var(--lp-ink)]"}`}>
        {label}{sort === k && <ArrowDown aria-hidden className="h-3 w-3" />}
      </button>
    </th>
  );
  return (
    <Panel id="jobs" title="Jobs compared" aside={
      <label className="flex cursor-pointer items-center gap-2 text-[13px] text-[var(--lp-ink-2)]">
        <input type="checkbox" checked={openOnly} onChange={(e) => setOpenOnly(e.target.checked)} className="h-4 w-4 accent-[var(--lp-green)]" />Open jobs only
      </label>
    }>
      {q.isLoading ? <Skeleton rows={5} /> : q.isError && !q.data ? <SectionError onRetry={() => void q.refetch()} error={q.error} />
        : !rows.length ? <SectionEmpty>{q.data?.length ? "No open jobs. Clear the filter to see closed ones." : "No jobs yet. Once a job has applicants, you can compare it with the others here."}</SectionEmpty>
        : (
          <>
            <div tabIndex={0} role="region" aria-label="Jobs table, scrolls sideways on small screens" className="lp-focus overflow-x-auto">
              <table className="w-full min-w-[720px] text-[13px]">
                <caption className="sr-only">Applicants and outcomes for each job, for people who applied in {rangeInfo(range).long}</caption>
                <thead className="border-b border-[var(--lp-line)] text-[12px]">
                  <tr>
                    <th scope="col" className="py-2 pr-2 text-left font-medium text-[var(--lp-muted)]">Job</th>
                    {th("applications", "Applied")}
                    <th scope="col" className="px-2 py-2 text-right font-medium text-[var(--lp-muted)]">Assessed</th>
                    {th("interviews", "Interviewed")}
                    <th scope="col" className="px-2 py-2 text-right font-medium text-[var(--lp-muted)]">{offersEstimated ? "Offers*" : "Offers"}</th>
                    {th("hires", "Hired")}
                    <th scope="col" className="px-2 py-2 text-right font-medium text-[var(--lp-muted)]">Rejected</th>
                    {th("rate", "Hire rate")}
                    <th scope="col" className="w-9"><span className="sr-only">Focus the pipeline on this job</span></th>
                  </tr>
                </thead>
                <tbody>
                  {shown.map((j) => {
                    const on = j.id === focusId;
                    return (
                      <tr key={j.id} className={`border-b border-[var(--lp-line)] last:border-0 ${on ? "bg-[var(--lp-green-soft)]" : ""}`}>
                        <th scope="row" className="max-w-[240px] py-2.5 pr-2 text-left font-normal">
                          <span className="block truncate font-medium text-[var(--lp-ink)]">{j.title}</span>
                          <span className="block truncate text-[12px] text-[var(--lp-muted)]">{[j.department, j.status === "active" ? "Open" : nice(j.status)].filter(Boolean).join(" · ")}</span>
                        </th>
                        <td className="px-2 py-2.5">
                          <span className="flex items-center justify-end gap-2"><span className="hidden w-16 sm:block"><HBar value={j.applications} max={max} height={8} /></span><span className="lp-mono lp-tab w-7 text-right text-[var(--lp-ink)]">{j.applications}</span></span>
                        </td>
                        {[j.assessments, j.interviews, j.offers, j.hires, j.rejected].map((n, i) => <td key={i} className="lp-mono lp-tab px-2 py-2.5 text-right text-[var(--lp-ink-2)]">{n ?? 0}</td>)}
                        <td className="lp-mono lp-tab px-2 py-2.5 text-right text-[var(--lp-ink)]" title={j.applications < MIN_SAMPLE ? `Fewer than ${MIN_SAMPLE} applicants, too few for a rate` : undefined}>{j.applications >= MIN_SAMPLE ? fmtPct(j.hires, j.applications) : "–"}</td>
                        <td className="py-1 pl-1 text-right">
                          <button type="button" onClick={() => { onFocus(on ? null : j.id); if (!on) window.scrollTo({ top: 0, behavior: "smooth" }); }} aria-pressed={on} aria-label={on ? `Show all jobs in the pipeline instead of ${j.title}` : `Show only ${j.title} in the pipeline`} title={on ? "Showing this job above. Click to clear." : "Show only this job in the summary and pipeline"}
                            className={`lp-focus grid h-8 w-8 place-items-center rounded-[3px] ${on ? "bg-[var(--lp-green)] text-[var(--lp-paper)]" : "text-[var(--lp-muted)] hover:bg-[var(--lp-paper-2)] hover:text-[var(--lp-ink)]"}`}>
                            <Crosshair aria-hidden className="h-4 w-4" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 py-3 text-[12px] text-[var(--lp-muted)]">
              <span>Counts are people who applied in {rangeInfo(range).long}. Hire rate needs at least {MIN_SAMPLE} applicants.{offersEstimated && " *Offers are estimated from candidate stages for your role."}</span>
              {rows.length > 8 && <button type="button" onClick={() => setAll((v) => !v)} className="lp-focus lp-link text-[13px] font-medium text-[var(--lp-green)]">{all ? "Show fewer" : `Show all ${rows.length} jobs`}</button>}
            </div>
          </>
        )}
    </Panel>
  );
}

export function Sources({ q, range }: { q: Q<Source[]>; range: RangeValue }) {
  const rows = q.data ?? [];
  const max = Math.max(1, ...rows.map((s) => s.candidates));
  return (
    <Panel id="sources" title="Where candidates come from" aside={<span className="text-[12px] text-[var(--lp-muted)]">all jobs · {rangeInfo(range).long}</span>}>
      {q.isLoading ? <Skeleton rows={4} /> : q.isError && !q.data ? <SectionError onRetry={() => void q.refetch()} error={q.error} />
        : !rows.length ? <SectionEmpty>No candidates in this period.</SectionEmpty>
        : (
          <>
            <ul className="py-2">
              {rows.slice(0, 8).map((s) => (
                <li key={s.source} className="grid grid-cols-[6.5rem_1fr_2.5rem] items-center gap-x-3 py-2 text-[13px] sm:grid-cols-[8rem_1fr_2.5rem_7.5rem]">
                  <span className="truncate text-[var(--lp-ink-2)]" title={nice(s.source)}>{nice(s.source)}</span>
                  <HBar value={s.candidates} max={max} height={14} />
                  <span className="lp-mono lp-tab text-right font-medium text-[var(--lp-ink)]">{s.candidates}</span>
                  <span className="lp-mono hidden whitespace-nowrap text-right text-[12px] text-[var(--lp-muted)] sm:block">
                    {s.hires} hired{s.candidates >= MIN_SAMPLE ? ` · ${fmtPct(s.hires, s.candidates)}` : ""}
                  </span>
                </li>
              ))}
            </ul>
            <p className="pb-2 text-[12px] text-[var(--lp-muted)]">{rows.length > 8 ? `The top 8 of ${rows.length} sources. ` : ""}The hire share is shown for sources with at least {MIN_SAMPLE} candidates. "Not recorded" means no source was captured.</p>
          </>
        )}
    </Panel>
  );
}

// half-open (lo, hi] so fractional days such as 7.5 land in a bucket
const BUCKETS = [["Up to a week", -1, 7], ["8 to 14 days", 7, 14], ["15 to 30 days", 14, 30], ["31 to 60 days", 30, 60], ["Over 60 days", 60, Infinity]] as const;

export function TimeToHire({ q, allowed }: { q: Q<Hiring>; allowed: boolean }) {
  const d = q.data;
  const cols: Col[] = useMemo(() => !d ? [] : BUCKETS.map(([label, lo, hi]) => {
    const n = d.hires.filter((h) => h.days > lo && h.days <= hi).length;
    return { key: label, label, axis: label.replace("Up to a week", "≤ 7").replace(" to ", "–").replace(" days", "").replace("Over 60", "60+"), value: n, detail: `${label}: ${n} hire${n === 1 ? "" : "s"}` };
  }), [d]);
  const listed = d?.hires.length ?? 0;
  return (
    <Panel id="tth" title="Time to hire" aside={<span className="text-[12px] text-[var(--lp-muted)]">from applying to accepting · all time</span>}>
      {!allowed ? <SectionEmpty>Time to hire is shown to directors and above.</SectionEmpty>
        : q.isLoading ? <Skeleton rows={4} /> : q.isError && !d ? <SectionError onRetry={() => void q.refetch()} error={q.error} />
        : !d || d.totalHires === 0 ? <SectionEmpty>No one has accepted an offer yet. Once someone does, you will see how long hiring takes.</SectionEmpty>
        : (
          <div className="py-3">
            <dl className="grid grid-cols-3 gap-px overflow-hidden rounded-[3px] border border-[var(--lp-line)] bg-[var(--lp-line)] text-center">
              {[["Average", d.averageDays === null ? "–" : String(d.averageDays), "days"], ["Median", d.medianDays === null ? "–" : String(d.medianDays), "days"], ["Hires", String(d.totalHires), "counted"]].map(([k, v, u]) => (
                <div key={k} className="bg-[var(--lp-paper)] px-2 py-3">
                  <dt className="text-[12px] text-[var(--lp-muted)]">{k}</dt>
                  <dd className="lp-serif lp-tab text-[32px] leading-tight text-[var(--lp-ink)]">{v}</dd>
                  <dd className="text-[11px] text-[var(--lp-muted)]">{u}</dd>
                </div>
              ))}
            </dl>
            <p className="mb-2 mt-4 text-[13px] font-medium text-[var(--lp-ink)]">How long each hire took</p>
            <Columns cols={cols} unit="" name="Hires by days taken" height={96} />
            <p className="mt-3 text-[12px] text-[var(--lp-muted)]">
              The average and median cover all {d.totalHires} hires.{d.totalHires > listed ? ` The columns show the most recent ${listed}.` : ""}
              {d.averageDays !== null && d.medianDays !== null && d.totalHires >= MIN_SAMPLE && d.averageDays - d.medianDays >= 3 ? " The average is above the median, which usually means some hires took much longer than the rest." : ""}
            </p>
          </div>
        )}
    </Panel>
  );
}
