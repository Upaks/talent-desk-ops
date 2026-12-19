import { Panel, SectionError, SectionEmpty, Skeleton } from "@/components/dashboard/section";
import { HBar, PartsBar } from "./charts";
import { fmtPct, MIN_SAMPLE, pct, type Funnel, type RangeValue, rangeInfo } from "./analytics-data";

const share = (n: number, total: number) => (total === 0 ? "no applicants yet" : total < MIN_SAMPLE ? "too few applicants for a share" : `${fmtPct(n, total)} of applicants`);

type Q = { data?: Funnel; isLoading: boolean; isError: boolean; error: unknown; refetch: () => unknown };

const STEPS = (f: Funnel) => [
  { key: "applied", label: "Applied", n: f.applications, est: false },
  { key: "assessed", label: "Assessed", n: f.assessments, est: false },
  { key: "interviewed", label: "Interviewed", n: f.interviews, est: false },
  { key: "offered", label: "Offered", n: f.offers, est: true },
  { key: "hired", label: "Hired", n: f.hires, est: false },
];

/** The one place a conclusion is drawn from the funnel: the step where the smallest share moved on, if there is enough data to say. */
export function biggestDrop(f: Funnel, offersEstimated: boolean) {
  const s = STEPS(f);
  let worst: { from: string; to: string; kept: number; lost: number } | null = null;
  for (let i = 1; i < s.length; i++) {
    if (offersEstimated && (s[i].key === "offered" || s[i - 1].key === "offered")) continue;
    if (s[i - 1].n < MIN_SAMPLE * 2) continue;
    const kept = Math.round((s[i].n / s[i - 1].n) * 100);
    if (!worst || kept < worst.kept) worst = { from: s[i - 1].label, to: s[i].label, kept, lost: s[i - 1].n - s[i].n };
  }
  return worst;
}

export function Summary({ q, paceWeek, range, offersEstimated, scope }: { q: Q; paceWeek: number | null; range: RangeValue; offersEstimated: boolean; scope: string }) {
  const f = q.data;
  const period = rangeInfo(range).long;
  if (q.isError && !f) return <div className="rounded-[4px] border border-[var(--lp-line)] bg-[var(--lp-card)] px-5"><SectionError onRetry={() => void q.refetch()} error={q.error} /></div>;
  const inProcess = f ? Math.max(0, f.applications - f.hires - f.rejected - f.talentPool) : 0;
  const support: { label: string; value?: string; note: string }[] = [
    { label: "Applied", value: f && String(f.applications), note: paceWeek !== null && f && f.applications > 0 ? `about ${paceWeek < 10 ? paceWeek.toFixed(1) : Math.round(paceWeek)} a week` : "people who applied" },
    { label: "Reached an interview", value: f && String(f.interviews), note: f ? share(f.interviews, f.applications) : "" },
    { label: offersEstimated ? "Offers (estimated)" : "Offers made", value: f && String(f.offers), note: f ? share(f.offers, f.applications) : "" },
    { label: "Still in the process", value: f && String(inProcess), note: "not yet decided" },
  ];
  return (
    <section aria-label="Summary" className="grid overflow-hidden rounded-[4px] border border-[var(--lp-line)] bg-[var(--lp-card)] lg:grid-cols-[minmax(0,5fr)_minmax(0,8fr)]">
      <div className="border-b border-[var(--lp-line)] p-5 lg:border-b-0 lg:border-r">
        <p className="text-[13px] text-[var(--lp-muted)]">Hired · {scope}</p>
        <p className="lp-serif lp-tab mt-3 text-[72px] leading-[0.9] text-[var(--lp-green)]">
          {f ? f.hires : <span aria-label="Loading" className="inline-block h-[60px] w-20 animate-pulse rounded-[2px] bg-[rgba(22,20,15,0.08)] align-middle motion-reduce:animate-none" />}
        </p>
        <p className="mt-4 max-w-[34ch] text-[14px] leading-relaxed text-[var(--lp-ink-2)]">
          {!f ? "" : f.applications === 0 ? `No one applied in ${period}.`
            : f.hires === 0 ? `None of the ${f.applications} people who applied in ${period} has been hired yet.`
            : f.applications < MIN_SAMPLE ? `Out of ${f.applications} ${f.applications === 1 ? "person" : "people"} who applied in ${period}.`
            : `${fmtPct(f.hires, f.applications)} of the ${f.applications} people who applied in ${period}.`}
        </p>
      </div>
      <ul className="grid grid-cols-2 gap-px bg-[var(--lp-line)] sm:grid-cols-4 lg:grid-cols-2">
        {support.map((t) => (
          <li key={t.label} className="bg-[var(--lp-card)] p-4">
            <p className="text-[13px] text-[var(--lp-muted)]">{t.label}</p>
            <p className="lp-serif lp-tab mt-2 text-[38px] leading-none text-[var(--lp-ink)]">
              {t.value ?? <span aria-label="Loading" className="inline-block h-8 w-10 animate-pulse rounded-[2px] bg-[rgba(22,20,15,0.08)] align-middle motion-reduce:animate-none" />}
            </p>
            <p className="mt-2 text-[12px] text-[var(--lp-muted)]">{t.note}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function Pipeline({ q, range, offersEstimated, scope }: { q: Q; range: RangeValue; offersEstimated: boolean; scope: string }) {
  const f = q.data;
  const steps = f ? STEPS(f) : [];
  const top = f?.applications ?? 0;
  const drop = f ? biggestDrop(f, offersEstimated) : null;
  const inProcess = f ? Math.max(0, f.applications - f.hires - f.rejected - f.talentPool) : 0;
  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]">
      <Panel id="pipeline" title="Hiring pipeline" aside={<span className="text-[12px] text-[var(--lp-muted)]">{scope} · applied in {rangeInfo(range).long}</span>}>
        {q.isLoading ? <Skeleton rows={5} /> : q.isError && !f ? <SectionError onRetry={() => void q.refetch()} error={q.error} />
          : top === 0 ? <SectionEmpty>No one applied in this period, so there is no pipeline to show. Try a longer period, or share a job's application link to start collecting applicants.</SectionEmpty>
          : (
            <>
              <ol className="py-2">
                {steps.map((s, i) => {
                  const prev = i > 0 ? steps[i - 1].n : 0;
                  const conv = i > 0 && prev > 0 ? Math.min(100, Math.round((s.n / prev) * 100)) : null;
                  return (
                    <li key={s.key} className="grid grid-cols-[5.5rem_1fr_2.5rem] items-center gap-x-3 py-[9px] sm:grid-cols-[6.5rem_1fr_2.75rem_8rem]">
                      <span className="text-[13px] text-[var(--lp-ink-2)]">{s.label}{s.est && offersEstimated ? <span className="text-[var(--lp-muted)]"> *</span> : null}</span>
                      <HBar value={s.n} max={top} height={20} opacity={1 - i * 0.15} />
                      <span className="lp-mono lp-tab text-right text-[15px] font-medium text-[var(--lp-ink)]">{s.n}</span>
                      <span className="lp-mono hidden whitespace-nowrap text-right text-[12px] text-[var(--lp-muted)] sm:block">
                        {i === 0 ? "" : conv === null || top < MIN_SAMPLE ? "–" : `${conv}% of ${steps[i - 1].label.toLowerCase()}`}
                      </span>
                    </li>
                  );
                })}
              </ol>
              <div className="mb-2 mt-1 border-t border-[var(--lp-line)] pt-3 text-[13px] leading-relaxed text-[var(--lp-ink-2)]">
                {drop ? (
                  <p><span className="font-medium text-[var(--lp-ink)]">Where most people stop:</span> between {drop.from.toLowerCase()} and {drop.to.toLowerCase()}, where {drop.kept}% moved on ({drop.lost} did not).</p>
                ) : (
                  <p className="text-[var(--lp-muted)]">{top < MIN_SAMPLE * 2 ? `With ${top} applicant${top === 1 ? "" : "s"} so far, the share that moves on at each step is too small a sample to read a pattern from.` : "Not enough people have reached the later steps yet to say where most stop."}</p>
                )}
                {offersEstimated && <p className="mt-1 text-[12px] text-[var(--lp-muted)]">* Offers are estimated from candidate stages for your role, so they are left out of the comparison above.</p>}
              </div>
            </>
          )}
      </Panel>

      <Panel id="outcomes" title="Where everyone ended up" aside={<span className="text-[12px] text-[var(--lp-muted)]">same people as the pipeline</span>}>
        {q.isLoading ? <Skeleton rows={4} /> : q.isError && !f ? <SectionError onRetry={() => void q.refetch()} error={q.error} />
          : !f || top === 0 ? <SectionEmpty>Outcomes appear once people have applied.</SectionEmpty>
          : (
            <div className="py-3">
              <PartsBar label="Outcome of everyone who applied" total={top} parts={[
                { key: "hired", label: "Hired", value: f.hires, color: "#1e4d3b" },
                { key: "process", label: "Still in the process", value: inProcess, color: "#8aa898" },
                { key: "pool", label: "Talent pool", value: f.talentPool, color: "#b7791f", pattern: true },
                { key: "rejected", label: "Rejected", value: f.rejected, color: "#c8442b" },
              ]} />
              <p className="mt-4 text-[12px] leading-relaxed text-[var(--lp-muted)]">
                {top >= MIN_SAMPLE ? `${pct(f.rejected, top)}% of applicants were rejected and ${pct(f.talentPool, top)}% were kept in the talent pool for later. ` : ""}"Still in the process" is everyone who has not been hired, rejected or put in the talent pool.
              </p>
            </div>
          )}
      </Panel>
    </div>
  );
}
