import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { formatDistanceToNow, formatDuration, intervalToDuration } from "date-fns";
import { Loader2, RefreshCw } from "lucide-react";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { apiJson } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { btnOutline } from "@/components/jobs/jobs-ui";
import { Skeleton, SectionError } from "@/components/dashboard/section";
import { RunPill } from "./run-ui";
import { errText, isLive, runState, STEP_META, type Execution } from "./workflow-model";

const stepTone = (s: string) => (s === "failed" ? "bg-[var(--lp-signal)]" : s === "skipped" ? "bg-[var(--lp-amber)]" : s === "completed" ? "bg-[var(--lp-green)]" : "bg-[var(--lp-muted)]");
const STEP_WORD: Record<string, string> = { completed: "Done", failed: "Failed", skipped: "Skipped" };
const ago = (iso: string) => formatDistanceToNow(new Date(iso), { addSuffix: true });
const took = (e: Execution) => {
  if (!e.completedAt) return null;
  const ms = new Date(e.completedAt).getTime() - new Date(e.startedAt).getTime();
  if (!(ms >= 0)) return null;
  if (ms < 1000) return "under a second";
  return formatDuration(intervalToDuration({ start: 0, end: ms }), { format: ["days", "hours", "minutes", "seconds"], delimiter: ", " }).split(", ").slice(0, 2).join(", ");
};

/** Every recent run of one workflow: what happened, when, and why it failed. */
export default function RunsSheet({ id, name, canStop, onClose }: { id: string; name: string; canStop: boolean; onClose: () => void }) {
  const qc = useQueryClient(); const { toast } = useToast();
  const key = [`/api/workflows/${id}/executions`];
  const q = useQuery<Execution[]>({ queryKey: key, staleTime: 0, refetchInterval: 15_000 });
  const [only, setOnly] = useState<"all" | "failed" | "live">("all");
  const cancel = useMutation({
    mutationFn: (eid: string) => apiJson("POST", `/api/workflows/executions/${eid}/cancel`, {}),
    onSuccess: () => { qc.invalidateQueries({ queryKey: key }); toast({ title: "Run stopped" }); },
    onError: (e) => toast({ title: "Could not stop it", description: errText(e), variant: "destructive" }),
  });
  const runs = q.data ?? [];
  const counts = useMemo(() => ({ failed: runs.filter((r) => r.status === "failed").length, live: runs.filter(isLive).length, done: runs.filter((r) => r.status === "completed").length }), [runs]);
  const shown = runs.filter((r) => only === "all" || (only === "failed" ? r.status === "failed" : isLive(r)));

  return (
    <Sheet open onOpenChange={(o) => { if (!o) onClose(); }}>
      <SheetContent side="right" className="lp-root flex w-full flex-col gap-0 overflow-y-auto border-l border-[var(--lp-line-strong)] bg-[var(--lp-paper)] p-0 text-[var(--lp-ink)] sm:max-w-[520px]">
        <SheetHeader className="space-y-2 border-b border-[var(--lp-line)] px-6 pb-5 pr-14 pt-6 text-left">
          <SheetTitle className="lp-serif text-[30px] font-normal leading-none text-[var(--lp-ink)]">Runs</SheetTitle>
          <SheetDescription className="truncate text-[14px] text-[var(--lp-muted)]">{name}</SheetDescription>
        </SheetHeader>

        <div className="px-6 py-4">
          {q.isLoading ? <Skeleton rows={4} />
            : q.isError && !q.data ? <SectionError onRetry={() => void q.refetch()} error={q.error} />
            : runs.length === 0 ? (
              <div className="py-10 text-center">
                <p className="text-[15px] font-medium">It has not run yet</p>
                <p className="mx-auto mt-1 max-w-[34ch] text-[13px] leading-relaxed text-[var(--lp-muted)]">Once it is switched on and something starts it, each run will be listed here with what every step did.</p>
              </div>
            ) : (
              <>
                <div className="mb-4 flex flex-wrap items-center gap-2">
                  {([["all", `All ${runs.length}`], ["failed", `Failed ${counts.failed}`], ["live", `In progress ${counts.live}`]] as const).map(([k, l]) => (
                    <button key={k} type="button" aria-pressed={only === k} onClick={() => setOnly(k)} className={`lp-focus h-8 rounded-[3px] border px-3 text-[13px] font-medium ${only === k ? "border-[var(--lp-ink)] bg-[var(--lp-ink)] text-[var(--lp-paper)]" : "border-[var(--lp-line-strong)] bg-[var(--lp-card)] text-[var(--lp-ink-2)] hover:border-[var(--lp-ink)]"}`}>{l}</button>
                  ))}
                  <button type="button" onClick={() => void q.refetch()} aria-label="Refresh runs" className={`${btnOutline} ml-auto !h-8 !px-2`}><RefreshCw aria-hidden className={`h-3.5 w-3.5 ${q.isFetching ? "animate-spin motion-reduce:animate-none" : ""}`} /></button>
                </div>
                <p className="mb-3 text-[12px] text-[var(--lp-muted)]">The latest {runs.length} run{runs.length === 1 ? "" : "s"}, newest first. This list refreshes every 15 seconds.</p>
                {shown.length === 0 ? <p className="py-8 text-center text-[14px] text-[var(--lp-muted)]">No runs match.</p> : (
                  <ul className="space-y-3">
                    {shown.map((e) => {
                      const st = runState(e);
                      return (
                        <li key={e.id} className="rounded-[4px] border border-[var(--lp-line)] bg-[var(--lp-card)]">
                          <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
                            <RunPill state={st} />
                            <span className="text-[13px] text-[var(--lp-muted)]" title={new Date(e.startedAt).toLocaleString()}>Started {ago(e.startedAt)}{took(e) ? ` · took ${took(e)}` : ""}</span>
                          </div>
                          {e.errorMessage && <p role={st === "failed" ? "alert" : undefined} className={`border-t border-[var(--lp-line)] px-4 py-2.5 text-[13px] leading-relaxed ${st === "failed" ? "text-[var(--lp-signal)]" : "text-[var(--lp-ink-2)]"}`}>{e.errorMessage}</p>}
                          {st === "waiting" && e.nextRunAt && <p className="border-t border-[var(--lp-line)] px-4 py-2.5 text-[13px] text-[var(--lp-ink-2)]">Carries on {formatDistanceToNow(new Date(e.nextRunAt), { addSuffix: true })}.</p>}
                          {e.steps.length > 0 && (
                            <ol className="border-t border-[var(--lp-line)] px-4 py-3">
                              {e.steps.map((s) => (
                                <li key={s.index} className="grid grid-cols-[1rem_1fr] gap-x-3 py-1">
                                  <span aria-hidden className={`mt-[7px] h-2 w-2 rounded-full ${stepTone(s.status)}`} />
                                  <span className="text-[13px] leading-snug">
                                    <span className="text-[var(--lp-ink)]">{s.index + 1}. {STEP_META[s.type as keyof typeof STEP_META]?.title ?? s.type.replace(/_/g, " ")}</span>
                                    <span className="text-[var(--lp-muted)]"> · {STEP_WORD[s.status] ?? s.status}</span>
                                    {s.note && <span className="block text-[12px] text-[var(--lp-muted)]">{s.note}</span>}
                                  </span>
                                </li>
                              ))}
                            </ol>
                          )}
                          {canStop && isLive(e) && (
                            <div className="border-t border-[var(--lp-line)] px-4 py-2.5">
                              <button type="button" onClick={() => cancel.mutate(e.id)} disabled={cancel.isPending} className={btnOutline}>{cancel.isPending && <Loader2 aria-hidden className="h-3.5 w-3.5 animate-spin" />}Stop this run</button>
                            </div>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                )}
              </>
            )}
        </div>
      </SheetContent>
    </Sheet>
  );
}
