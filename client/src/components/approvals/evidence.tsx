import { useQueries, useQuery } from "@tanstack/react-query";
import { MessageSquareText } from "lucide-react";
import { CRITERIA } from "@/components/interview/evaluation-form";
import { Skeleton, SectionError } from "@/components/dashboard/section";
import type { Evaluation, Interview } from "@/types";
import { dateOf, ratingTone, summarise, type Reviewed } from "./approval-model";

const tone = (t: string) => (t === "good" ? "border-[var(--lp-green)] bg-[var(--lp-green-soft)] text-[var(--lp-green)]" : t === "bad" ? "border-[var(--lp-signal)] bg-[rgba(200,68,43,0.08)] text-[var(--lp-signal)]" : "border-[var(--lp-line-strong)] bg-[var(--lp-paper-2)] text-[var(--lp-ink-2)]");
const kind = (i: Interview) => `${i.type.charAt(0).toUpperCase()}${i.type.slice(1)} interview`;

/** Interviews for one candidate with every submitted evaluation, loaded together so the page can summarise them. */
export function useEvidence(candidateId: string) {
  const list = useQuery<Interview[]>({ queryKey: [`/api/interviews?candidateId=${candidateId}`], staleTime: 0 });
  const interviews = (Array.isArray(list.data) ? list.data : []).filter((i) => i.status !== "cancelled");
  // only a held interview can have evaluations
  const evals = useQueries({ queries: interviews.map((i) => ({ queryKey: [`/api/interviews/${i.id}/evaluations`], staleTime: 30_000, enabled: i.status === "completed" })) });
  const rows: Reviewed[] = interviews.map((interview, k) => ({ interview, evaluations: ((evals[k]?.data as { items?: Evaluation[] } | undefined)?.items) ?? [] }));
  return {
    interviews, rows, isLoading: list.isLoading || evals.some((e) => e.isLoading),
    isError: list.isError || evals.some((e) => e.isError), error: list.error ?? evals.find((e) => e.error)?.error, refetch: () => { void list.refetch(); evals.forEach((e) => void e.refetch()); },
  };
}

function Dots({ n }: { n: number }) {
  return <span aria-hidden className="flex gap-[3px]">{[1, 2, 3, 4, 5].map((k) => <span key={k} className={`h-[5px] w-4 rounded-full ${k <= Math.round(n) ? "bg-[var(--lp-green)]" : "bg-[rgba(22,20,15,0.1)]"}`} />)}</span>;
}

export function Verdict({ rows }: { rows: Reviewed[] }) {
  const s = summarise(rows);
  if (s.total === 0) return <p className="text-[14px] leading-relaxed text-[var(--lp-muted)]">No evaluations have been submitted yet, so there is nothing to base a decision on beyond the profile.</p>;
  return (
    <div>
      <p className="text-[15px] leading-snug">
        <span className="lp-serif text-[30px] leading-none">{s.positive} of {s.total}</span>{" "}
        <span className="text-[var(--lp-ink-2)]">{s.total === 1 ? "evaluation recommends" : "evaluations recommend"} hiring</span>
        {s.negative > 0 && <span className="text-[var(--lp-signal)]">, {s.negative} advise{s.negative === 1 ? "s" : ""} against</span>}
      </p>
      <p className="mt-1.5 flex flex-wrap gap-1.5">
        {s.tally.map(([r, n]) => <span key={r} className={`rounded-[3px] border px-2 py-0.5 text-[12px] font-medium ${tone(ratingTone(r))}`}>{n} {r}</span>)}
      </p>
      {s.criteria.length > 0 && (
        <dl className="mt-4 space-y-2">
          {s.criteria.map((c) => (
            <div key={c.key} className="grid grid-cols-[minmax(0,1fr)_auto_3rem] items-center gap-3 text-[13px]">
              <dt className="truncate text-[var(--lp-ink-2)]">{c.label}</dt>
              <dd><Dots n={c.avg!} /></dd>
              <dd className="lp-mono lp-tab text-right">{c.avg!.toFixed(1)}</dd>
            </div>
          ))}
        </dl>
      )}
      {s.criteria.length > 0 && <p className="mt-2 text-[12px] text-[var(--lp-muted)]">Average score out of 5, from the evaluations that scored each area.</p>}
    </div>
  );
}

export function Evaluations({ rows }: { rows: Reviewed[] }) {
  if (rows.length === 0) return <p className="text-[14px] text-[var(--lp-muted)]">No interviews on record.</p>;
  return (
    <ul className="space-y-5">
      {rows.map(({ interview: i, evaluations }) => (
        <li key={i.id}>
          <div className="flex items-baseline justify-between gap-3 text-[13px]">
            <span className="font-medium text-[var(--lp-ink)]">{kind(i)}{i.interviewerName ? <span className="font-normal text-[var(--lp-muted)]"> with {i.interviewerName}</span> : null}</span>
            <span className="shrink-0 text-[var(--lp-muted)]">{dateOf(i.conductedAt ?? i.scheduledAt)}</span>
          </div>
          {evaluations.length === 0 ? <p className="mt-1.5 text-[13px] text-[var(--lp-muted)]">{i.status === "completed" ? "No evaluation submitted for this interview." : "Not held yet."}</p> : (
            <ul className="mt-2 space-y-2">
              {evaluations.map((e) => (
                <li key={e.id} className="rounded-[4px] border border-[var(--lp-line)] bg-[var(--lp-card)] px-3.5 py-3">
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-[14px] font-medium">{e.evaluatorName ?? "Former member"}</span>
                    <span className={`rounded-[3px] border px-2 py-0.5 text-[12px] font-medium ${tone(ratingTone(e.overallRating))}`}>{e.overallRating}</span>
                  </div>
                  {CRITERIA.some((c) => e.scores?.[c.key]) && (
                    <p className="mt-1.5 flex flex-wrap gap-x-4 gap-y-0.5 text-[13px] text-[var(--lp-ink-2)]">
                      {CRITERIA.filter((c) => e.scores?.[c.key]).map((c) => <span key={c.key}>{c.label} <b className="lp-tab font-semibold text-[var(--lp-ink)]">{e.scores[c.key]!.score}/5</b></span>)}
                    </p>
                  )}
                  {e.overallComments && <p className="mt-2 flex gap-2 whitespace-pre-wrap break-words text-[14px] leading-relaxed text-[var(--lp-ink-2)]"><MessageSquareText aria-hidden className="mt-1 h-3.5 w-3.5 shrink-0 text-[var(--lp-muted)]" /><span>{e.overallComments}</span></p>}
                </li>
              ))}
            </ul>
          )}
        </li>
      ))}
    </ul>
  );
}

export function EvidenceState({ ev, children }: { ev: ReturnType<typeof useEvidence>; children: React.ReactNode }) {
  if (ev.isLoading) return <Skeleton rows={3} />;
  if (ev.isError) return <SectionError onRetry={ev.refetch} error={ev.error} />;
  return <>{children}</>;
}
