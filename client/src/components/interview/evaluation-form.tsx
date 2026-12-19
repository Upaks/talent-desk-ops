import { useEffect, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { Textarea } from "@/components/ui/textarea";
import type { Evaluation, EvaluationCriterion, EvaluationRating, Interview } from "@/types";
import { apiJson, queryClient } from "@/lib/queryClient";
import { refreshCandidates } from "@/lib/candidate-actions";
import { useToast } from "@/hooks/use-toast";
import { btnPrimary, Choice, field, hintCls, labelCls } from "@/components/jobs/jobs-ui";

export const CRITERIA: { key: EvaluationCriterion; label: string }[] = [
  { key: "technical", label: "Technical skills" },
  { key: "communication", label: "Communication" },
  { key: "problem_solving", label: "Problem solving" },
  { key: "cultural_fit", label: "Cultural fit" },
  { key: "leadership", label: "Leadership and initiative" },
];
export const RATINGS: EvaluationRating[] = ["Strong Hire", "Hire", "Neutral", "Do Not Hire", "Strong Do Not Hire"];

type Draft = Partial<Record<EvaluationCriterion, { score: number; comment: string }>>;
const area = `${field} h-auto py-2.5 leading-relaxed`;

/** Your evaluation of one interview: a 1 to 5 score per criterion (each optional), an overall note and a recommendation (required). */
export default function EvaluationForm({ interview, existingEvaluation, onComplete }: { interview: Interview; existingEvaluation?: Evaluation | null; onComplete?: () => void }) {
  const { toast } = useToast();
  const [scores, setScores] = useState<Draft>({});
  const [rating, setRating] = useState<string>("");
  const [comments, setComments] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [askFuture, setAskFuture] = useState(false);
  // submitting marks the interview completed, so doing it before the planned start deserves a second look
  const inFuture = (interview.status === "scheduled" || interview.status === "pending") && !!interview.scheduledAt && new Date(interview.scheduledAt).getTime() > Date.now();

  useEffect(() => {
    const e = existingEvaluation;
    setScores(Object.fromEntries(Object.entries(e?.scores ?? {}).map(([k, v]) => [k, { score: v!.score, comment: v!.comment ?? "" }])) as Draft);
    setRating(e?.overallRating ?? "");
    setComments(e?.overallComments ?? "");
  }, [existingEvaluation?.id]);

  const submit = useMutation({
    mutationFn: () => {
      if (!rating) throw new Error("Choose a recommendation");
      const orphan = CRITERIA.find((c) => (scores[c.key]?.comment ?? "").trim() && !((scores[c.key]?.score ?? 0) >= 1));
      if (orphan) throw new Error(`Pick a score for “${orphan.label}” or clear its comment`);
      const out: Record<string, { score: number; comment: string | null }> = {};
      for (const [k, v] of Object.entries(scores)) if (v && v.score >= 1) out[k] = { score: v.score, comment: v.comment.trim() || null };
      return apiJson("PUT", `/api/interviews/${interview.id}/evaluation`, { overallRating: rating, overallComments: comments.trim() || null, scores: out });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ predicate: (q) => typeof q.queryKey[0] === "string" && (q.queryKey[0] as string).startsWith("/api/interviews") });
      refreshCandidates(interview.candidateId);
      toast({ title: "Evaluation saved", description: `Your evaluation of ${interview.candidateName ?? "the candidate"} has been saved.` });
      onComplete?.();
    },
    onError: (e: Error) => { setError(e.message); toast({ title: "Could not save the evaluation", description: e.message, variant: "destructive" }); },
  });

  const setScore = (k: EvaluationCriterion, n: number) => setScores((s) => ({ ...s, [k]: { score: n, comment: s[k]?.comment ?? "" } }));
  const setComment = (k: EvaluationCriterion, c: string) => setScores((s) => ({ ...s, [k]: { score: s[k]?.score ?? 0, comment: c } }));

  return (
    <form onSubmit={(e) => { e.preventDefault(); setError(null); if (inFuture && !askFuture) { setAskFuture(true); return; } submit.mutate(); }} noValidate className="space-y-8">
      <div>
        <h3 className="text-[13px] font-medium text-[var(--lp-muted)]">Scores <span className="font-normal">(1 is weak, 5 is outstanding; skip what you did not assess)</span></h3>
        <ul className="mt-2 divide-y divide-[var(--lp-line)] rounded-[4px] border border-[var(--lp-line)] bg-[var(--lp-card)]">
          {CRITERIA.map((c) => {
            const cur = scores[c.key]?.score ?? 0;
            return (
              <li key={c.key} className="px-4 py-4">
                <fieldset>
                  <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
                    <legend className="text-[15px] font-medium text-[var(--lp-ink)]">{c.label}</legend>
                    <div className="flex items-center gap-1.5">
                      {[1, 2, 3, 4, 5].map((n) => (
                        <label key={n} className="relative cursor-pointer">
                          <input type="radio" name={`score-${c.key}`} checked={cur === n} onChange={() => setScore(c.key, n)} className="peer sr-only" aria-label={`${c.label}: ${n} out of 5`} />
                          <span className="lp-tab flex h-9 w-9 items-center justify-center rounded-[3px] border border-[var(--lp-line-strong)] bg-[var(--lp-paper)] text-[14px] text-[var(--lp-ink-2)] transition-colors hover:border-[var(--lp-ink)] peer-checked:border-[var(--lp-green)] peer-checked:bg-[var(--lp-green)] peer-checked:text-white peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-[var(--lp-green)]">{n}</span>
                        </label>
                      ))}
                      <button type="button" disabled={!cur} onClick={() => setScores((s) => { const x = { ...s }; delete x[c.key]; return x; })} className="lp-focus ml-1 rounded-[2px] px-1.5 py-1 text-[13px] text-[var(--lp-muted)] underline underline-offset-2 hover:text-[var(--lp-ink)] disabled:invisible">Clear</button>
                    </div>
                  </div>
                  <Textarea rows={2} maxLength={5000} aria-label={`Comments on ${c.label.toLowerCase()}`} placeholder="Comments (optional)" className={`${area} mt-3 min-h-[64px]`} value={scores[c.key]?.comment ?? ""} onChange={(e) => setComment(c.key, e.target.value)} />
                </fieldset>
              </li>
            );
          })}
        </ul>
      </div>

      <div>
        <label htmlFor="ev-comments" className={labelCls}>Overall comments</label>
        <Textarea id="ev-comments" rows={5} maxLength={20000} placeholder="Your overall assessment of the candidate" className={`${area} min-h-[120px]`} value={comments} onChange={(e) => setComments(e.target.value)} />
      </div>

      <Choice legend="Your recommendation" name={`rating-${interview.id}`} value={rating} onChange={setRating} cols="grid-cols-1 sm:grid-cols-3 lg:grid-cols-5" options={RATINGS.map((r) => ({ value: r, name: r }))} />
      <p className={`${hintCls} -mt-5`}>Required. Colleagues see your evaluation only after they submit their own.</p>
      {error && <p role="alert" className="text-[13px] text-[var(--lp-signal)]">{error}</p>}
      {askFuture && (
        <div role="alert" className="rounded-[3px] border border-[var(--lp-amber)] bg-[rgba(183,121,31,0.1)] p-4 text-[14px] leading-relaxed text-[var(--lp-ink-2)]">
          <p className="font-medium text-[var(--lp-ink)]">This interview has not happened yet.</p>
          <p className="mt-1">It is planned for {new Date(interview.scheduledAt!).toLocaleString()}. Submitting feedback now marks it as completed and moves the candidate on. Submit anyway only if the interview already took place.</p>
          <button type="button" className="lp-focus mt-2 rounded-[2px] px-1 py-0.5 text-[13px] font-medium text-[var(--lp-green)] underline underline-offset-2" onClick={() => setAskFuture(false)}>Go back</button>
        </div>
      )}

      <div className="flex justify-end">
        <button type="submit" className={btnPrimary} disabled={submit.isPending}>
          {submit.isPending ? <><Loader2 aria-hidden className="h-4 w-4 animate-spin" />Saving…</> : askFuture ? "Submit anyway" : existingEvaluation ? "Update evaluation" : "Submit evaluation"}
        </button>
      </div>
    </form>
  );
}
