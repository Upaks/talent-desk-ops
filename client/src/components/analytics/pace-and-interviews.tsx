import { useMemo } from "react";
import { Panel, SectionError, SectionEmpty, Skeleton } from "@/components/dashboard/section";
import { Columns, HBar, type Col } from "./charts";
import { INTERVIEW_CAP, MIN_SAMPLE, RANGES, rangeInfo, useFunnel, useInterviewsInRange, type InterviewRow, type RangeValue } from "./analytics-data";

const WINDOWS = RANGES.filter((r) => r.days) as unknown as { v: RangeValue; label: string; days: number }[];
const oneDp = (n: number) => (n < 10 ? n.toFixed(1) : String(Math.round(n)));

/** Average applications per week over four windows that all end today. A faster recent pace shows as a taller short bar. */
export function Pace({ jobId, scope }: { jobId: string | null; scope: string }) {
  const q7 = useFunnel("7", jobId), q30 = useFunnel("30", jobId), q90 = useFunnel("90", jobId), q365 = useFunnel("365", jobId);
  const qs = [q7, q30, q90, q365];
  const loading = qs.some((q) => q.isLoading);
  const failed = qs.find((q) => q.isError && !q.data);
  const vals = WINDOWS.map((w, i) => ({ w, n: qs[i].data?.applications ?? 0, perWeek: ((qs[i].data?.applications ?? 0) / w.days) * 7 }));
  const total = vals[3].n;
  // only say "faster/slower" when both windows hold enough people and the gap is clear
  const [d30, d90] = [vals[1], vals[2]];
  const trend = d30.n >= MIN_SAMPLE * 2 && d90.n >= MIN_SAMPLE * 3 ? d30.perWeek / d90.perWeek : null;
  return (
    <Panel id="pace" title="Application pace" aside={<span className="text-[12px] text-[var(--lp-muted)]">{scope}</span>}>
      {loading ? <Skeleton rows={4} /> : failed ? <SectionError onRetry={() => failed.refetch()} error={failed.error} />
        : total === 0 ? <SectionEmpty>No applications in the last year, so there is no pace to show.</SectionEmpty>
        : (
          <div className="py-3">
            <ul aria-label="Average applications per week">
              {vals.map(({ w, n, perWeek }) => (
                <li key={w.v} aria-label={`Last ${w.label}: ${oneDp(perWeek)} a week, ${n} applied`} className="grid grid-cols-[5.5rem_1fr_3rem] items-center gap-x-3 py-[7px] sm:grid-cols-[6.5rem_1fr_3.5rem_8rem]">
                  <span className="text-[13px] text-[var(--lp-ink-2)]">Last {w.label}</span>
                  <HBar value={perWeek} max={Math.max(...vals.map((v) => v.perWeek))} height={18} />
                  <span className="lp-mono lp-tab text-right text-[15px] font-medium text-[var(--lp-ink)]">{oneDp(perWeek)}</span>
                  <span className="lp-mono hidden text-right text-[12px] text-[var(--lp-muted)] sm:block">{n} applied</span>
                </li>
              ))}
            </ul>
            <p className="mt-3 text-[13px] leading-relaxed text-[var(--lp-ink-2)]">
              {trend === null ? "Not enough applications in the last 30 and 90 days to say whether the pace is changing."
                : trend >= 1.25 ? `Applications are arriving faster than the 90-day average: ${oneDp(d30.perWeek)} a week lately against ${oneDp(d90.perWeek)}.`
                : trend <= 0.8 ? `Applications have slowed compared with the 90-day average: ${oneDp(d30.perWeek)} a week lately against ${oneDp(d90.perWeek)}.`
                : "The recent pace is close to the 90-day average."}
            </p>
            <p className="mt-1 text-[12px] text-[var(--lp-muted)]">Average new applications per week; the number on each row is that average. Each window ends today, so longer ones include the shorter ones.</p>
          </div>
        )}
    </Panel>
  );
}

const DAY = 86_400_000;
/** Day buckets for a short span, weeks up to four months, months beyond that. */
function bucketise(rows: InterviewRow[], range: RangeValue, now: number): Col[] {
  const times = rows.map((r) => (r.scheduledAt ? new Date(r.scheduledAt).getTime() : NaN)).filter((t) => !isNaN(t));
  if (!times.length) return [];
  const days = rangeInfo(range).days;
  const start = days ? now - days * DAY : Math.min(...times);
  const span = Math.max(1, Math.ceil((now - start) / DAY));
  const unit: "day" | "week" | "month" = span <= 14 ? "day" : span <= 120 ? "week" : "month";
  const floor = (t: number) => {
    const d = new Date(t); d.setHours(0, 0, 0, 0);
    if (unit === "week") d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
    if (unit === "month") d.setDate(1);
    return d;
  };
  const step = (d: Date) => { const n = new Date(d); if (unit === "day") n.setDate(n.getDate() + 1); else if (unit === "week") n.setDate(n.getDate() + 7); else n.setMonth(n.getMonth() + 1); return n; };
  const counts = new Map<number, number>();
  for (const t of times) { const k = floor(t).getTime(); counts.set(k, (counts.get(k) ?? 0) + 1); }
  const cols: Col[] = [];
  for (let d = floor(start); d.getTime() <= now; d = step(d)) {
    const n = counts.get(d.getTime()) ?? 0;
    const axis = unit === "month" ? d.toLocaleDateString(undefined, { month: "short", year: "2-digit" }) : d.toLocaleDateString(undefined, { day: "numeric", month: "short" });
    const lead = unit === "day" ? "" : unit === "week" ? "Week of " : "";
    const full = unit === "month" ? d.toLocaleDateString(undefined, { month: "long", year: "numeric" }) : d.toLocaleDateString(undefined, { weekday: unit === "day" ? "short" : undefined, day: "numeric", month: "short" });
    cols.push({ key: String(d.getTime()), label: axis, axis, value: n, detail: `${lead}${full}: ${n} interview${n === 1 ? "" : "s"}` });
  }
  return cols.slice(-60);
}

const OUTCOMES = [
  { key: "completed", label: "Completed", color: "#1e4d3b" },
  { key: "no_show", label: "No show", color: "#c8442b" },
  { key: "cancelled", label: "Cancelled", color: "#8c887c" },
  { key: "open", label: "Open or pending", color: "#b7791f" },
] as const;
const TYPE_LABEL: Record<string, string> = { phone: "Phone", video: "Video", onsite: "On site" };

export function Interviews({ range }: { range: RangeValue }) {
  const q = useInterviewsInRange(range);
  const rows = q.data;
  const stats = useMemo(() => {
    if (!rows) return null;
    const c = { completed: 0, no_show: 0, cancelled: 0, open: 0 };
    const types: Record<string, number> = {};
    for (const r of rows) {
      if (r.status === "completed") c.completed++; else if (r.status === "no_show") c.no_show++; else if (r.status === "cancelled") c.cancelled++; else c.open++;
      types[r.type] = (types[r.type] ?? 0) + 1;
    }
    const held = c.completed + c.no_show;
    return { c, types, held, total: rows.length, cols: bucketise(rows, range, Date.now()) };
  }, [rows, range]);
  const capped = (rows?.length ?? 0) >= INTERVIEW_CAP;

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]">
      <Panel id="int-activity" title="Interview activity" aside={<span className="text-[12px] text-[var(--lp-muted)]">all jobs · {rangeInfo(range).long}</span>}>
        {q.isLoading ? <Skeleton rows={4} /> : q.isError && !rows ? <SectionError onRetry={() => void q.refetch()} error={q.error} />
          : !stats || stats.total === 0 ? <SectionEmpty>No interviews were scheduled in this period.</SectionEmpty>
          : (
            <div className="py-3">
              <Columns cols={stats.cols} unit="" name="Interviews over time" />
              <p className="mt-3 text-[12px] text-[var(--lp-muted)]">
                Interviews by the day they were scheduled for, up to today.{capped && ` This is the most recent ${INTERVIEW_CAP}; earlier ones in the period are not counted.`}
              </p>
            </div>
          )}
      </Panel>

      <Panel id="int-outcomes" title="How interviews ended" aside={<span className="text-[12px] text-[var(--lp-muted)]">{stats ? `${stats.total} scheduled` : ""}</span>}>
        {q.isLoading ? <Skeleton rows={4} /> : q.isError && !rows ? <SectionError onRetry={() => void q.refetch()} error={q.error} />
          : !stats || stats.total === 0 ? <SectionEmpty>Outcomes appear once interviews have taken place.</SectionEmpty>
          : (
            <div className="py-3">
              <ul className="space-y-2.5">
                {OUTCOMES.map((o) => (
                  <li key={o.key} className="grid grid-cols-[8.5rem_1fr_2.25rem] items-center gap-x-3 text-[13px]">
                    <span className="flex items-center gap-2 text-[var(--lp-ink-2)]"><span aria-hidden className="h-2.5 w-2.5 shrink-0 rounded-[2px]" style={{ background: o.color }} />{o.label}</span>
                    <HBar value={stats.c[o.key]} max={stats.total} className="" color={o.color} height={12} />
                    <span className="lp-mono lp-tab text-right text-[var(--lp-ink)]">{stats.c[o.key]}</span>
                  </li>
                ))}
              </ul>
              <p className="mt-4 border-t border-[var(--lp-line)] pt-3 text-[13px] leading-relaxed text-[var(--lp-ink-2)]">
                {stats.held >= MIN_SAMPLE
                  ? <>{capped ? "Among the most recent interviews: " : ""}Of the {stats.held} interviews that went ahead, <span className="font-medium text-[var(--lp-ink)]">{Math.round((stats.c.completed / stats.held) * 100)}%</span> were completed and {stats.c.no_show} had a no-show.</>
                  : "Too few interviews have gone ahead to give a completion rate."}
                {stats.c.open > 0 && ` ${stats.c.open} ${stats.c.open === 1 ? "interview is" : "interviews are"} still scheduled or waiting for a time, so not counted as completed.`}
              </p>
              <p className="mt-2 text-[12px] text-[var(--lp-muted)]">
                {Object.entries(stats.types).sort((a, b) => b[1] - a[1]).map(([t, n]) => `${TYPE_LABEL[t] ?? t} ${n}`).join(" · ")}{capped && ` · limited to the most recent ${INTERVIEW_CAP}`}
              </p>
            </div>
          )}
      </Panel>
    </div>
  );
}
