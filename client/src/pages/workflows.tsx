import { useMemo, useState } from "react";
import { useLocation } from "wouter";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { formatDistanceToNow } from "date-fns";
import { AlertTriangle, Copy, History, MoreHorizontal, Pencil, Play, Plus, Search, Trash2, Zap } from "lucide-react";
import AppShell from "@/components/layout/app-shell";
import NotificationBell from "@/components/notifications/notification-bell";
import { Switch } from "@/components/ui/switch";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { SectionError, Skeleton } from "@/components/dashboard/section";
import { useToast } from "@/hooks/use-toast";
import { apiJson } from "@/lib/queryClient";
import { btnDanger, btnOutline, btnPrimary, btnQuiet } from "@/components/jobs/jobs-ui";
import { StepChain, RunPill } from "@/components/workflows/run-ui";
import RunsSheet from "@/components/workflows/runs-sheet";
import RunDialog from "@/components/workflows/run-dialog";
import { errText, runState, stepSummary, triggerShort, useJobTitles, useRecentRuns, useWorkflowPermissions, useWorkflows, type WorkflowRow, statusLabel } from "@/components/workflows/workflow-model";
import { useQuery } from "@tanstack/react-query";

// kept for anything that still imports them from here
export { TRIGGER_LABELS } from "@/components/workflows/workflow-model";
export type { WorkflowRow } from "@/components/workflows/workflow-model";

type Tab = "all" | "on" | "off" | "attention";
const item = "lp-focus cursor-pointer gap-2 rounded-[3px] px-2.5 py-2 text-[14px] text-[var(--lp-ink)] focus:bg-[var(--lp-paper)] data-[disabled]:opacity-50";
const icon = "h-4 w-4 text-[var(--lp-muted)]";
const defer = (f: () => void) => window.setTimeout(f, 0); // let the menu close first so focus returns cleanly

function triggerLine(w: WorkflowRow) {
  const base = triggerShort(w.triggerType);
  return w.triggerType === "candidate_status_change" && w.triggerConfig?.toStatus ? `${base}: to ${statusLabel(w.triggerConfig.toStatus)}` : base;
}

export default function Workflows() {
  const [, setLocation] = useLocation();
  const { toast } = useToast(); const qc = useQueryClient();
  const { canManage, canEdit } = useWorkflowPermissions();
  const list = useWorkflows();
  const jobs = useJobTitles();
  const all = list.data ?? [];
  const recent = useRecentRuns(all.map((w) => w.id));

  const [tab, setTab] = useState<Tab>("all");
  const [q, setQ] = useState("");
  const [runsFor, setRunsFor] = useState<WorkflowRow | null>(null);
  const [runFor, setRunFor] = useState<WorkflowRow | null>(null);
  const [delFor, setDelFor] = useState<WorkflowRow | null>(null);

  const refresh = () => qc.invalidateQueries({ queryKey: ["/api/workflows"] });
  const fail = (t: string) => (e: unknown) => toast({ title: t, description: errText(e), variant: "destructive" });
  const toggle = useMutation({
    mutationFn: (v: { id: string; isActive: boolean }) => apiJson("PATCH", `/api/workflows/${v.id}`, { isActive: v.isActive }),
    onSuccess: (_d, v) => { refresh(); toast({ title: v.isActive ? "Workflow switched on" : "Workflow switched off" }); }, onError: fail("Could not change that"),
  });
  const del = useMutation({
    mutationFn: (id: string) => apiJson("DELETE", `/api/workflows/${id}`),
    onSuccess: () => { refresh(); setDelFor(null); toast({ title: "Workflow deleted" }); }, onError: fail("Could not delete"),
  });
  const dup = useMutation({
    mutationFn: (w: WorkflowRow) => apiJson<WorkflowRow>("POST", "/api/workflows", { name: `Copy of ${w.name}`.slice(0, 200), description: w.description, isActive: false, triggerType: w.triggerType, triggerConfig: w.triggerConfig ?? {}, steps: w.steps }),
    onSuccess: (row) => { refresh(); toast({ title: "Copy created", description: "It is switched off. Open it to review before you turn it on." }); if (row?.id) setLocation(`/workflows/${row.id}/edit`); },
    onError: fail("Could not copy it"),
  });

  /** A workflow needs attention when its most recent run failed. Only what the runs list says; nothing is guessed. */
  const lastRun = (id: string) => recent.get(id)?.runs[0];
  const needs = (w: WorkflowRow) => lastRun(w.id)?.status === "failed";
  const counts = useMemo(() => ({ on: all.filter((w) => w.isActive).length, off: all.filter((w) => !w.isActive).length, attention: all.filter(needs).length }), [all, recent]); // eslint-disable-line react-hooks/exhaustive-deps
  const needle = q.trim().toLowerCase();
  const shown = all.filter((w) => (tab === "all" || (tab === "on" ? w.isActive : tab === "off" ? !w.isActive : needs(w))) && (!needle || `${w.name} ${w.description ?? ""}`.toLowerCase().includes(needle)));
  const worker = useQuery<{ alive: boolean; waitingMessages: number; failedMessages: number; overdueWorkflowRuns: number }>({ queryKey: ["/api/system/worker"], enabled: canManage, staleTime: 30_000 });
  const workerBad = canManage && worker.data && (!worker.data.alive || worker.data.failedMessages > 0 || worker.data.overdueWorkflowRuns > 0);

  const tabs: { k: Tab; label: string; n?: number }[] = [{ k: "all", label: "All", n: all.length }, { k: "on", label: "On", n: counts.on }, { k: "off", label: "Off", n: counts.off }, { k: "attention", label: "Needs attention", n: counts.attention }];

  return (
    <AppShell>
      <div className="mx-auto w-full max-w-[1180px] px-4 pb-14 pt-5 sm:px-6 lg:px-8">
        <header className="mb-6 flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
          <div className="min-w-0">
            <h1 className="lp-serif text-[34px] leading-none text-[var(--lp-ink)]">Workflows</h1>
            <p className="mt-2 max-w-[62ch] text-[14px] leading-relaxed text-[var(--lp-muted)]">Steps that run by themselves when something happens, such as sending an email when a candidate moves to a new stage. Open a workflow to change it, or Runs to see what it did.</p>
          </div>
          <div className="flex items-center gap-3">
            <NotificationBell />
            {canManage && <button type="button" onClick={() => setLocation("/workflows/new")} className="lp-focus inline-flex h-10 items-center gap-1.5 rounded-[3px] bg-[var(--lp-green)] px-4 text-[14px] font-medium text-[var(--lp-paper)] transition-colors hover:bg-[#173d2f]"><Plus aria-hidden className="h-4 w-4" />New workflow</button>}
          </div>
        </header>

        {workerBad && worker.data && (
          <div role="alert" className="mb-5 flex gap-3 rounded-[4px] border border-[var(--lp-signal)] bg-[rgba(200,68,43,0.07)] px-4 py-3 text-[14px] leading-relaxed">
            <AlertTriangle aria-hidden className="mt-0.5 h-4 w-4 shrink-0 text-[var(--lp-signal)]" />
            <p>
              {!worker.data.alive ? "The background helper is not running, so workflow steps are waiting. " : ""}
              {worker.data.overdueWorkflowRuns > 0 && `${worker.data.overdueWorkflowRuns} workflow step${worker.data.overdueWorkflowRuns === 1 ? " is" : "s are"} late. `}
              {worker.data.failedMessages > 0 && `${worker.data.failedMessages} message${worker.data.failedMessages === 1 ? "" : "s"} failed to send.`}
            </p>
          </div>
        )}

        {!list.isLoading && !list.isError && all.length > 0 && (
          <div className="mb-5 flex flex-wrap items-center gap-x-5 gap-y-3">
            <div role="tablist" aria-label="Show" className="flex overflow-hidden rounded-[3px] border border-[var(--lp-line-strong)]">
              {tabs.map((t) => (
                <button key={t.k} type="button" role="tab" aria-selected={tab === t.k} onClick={() => setTab(t.k)}
                  className={`lp-focus h-9 px-3 text-[13px] font-medium transition-colors [&:not(:first-child)]:border-l [&:not(:first-child)]:border-[var(--lp-line)] ${tab === t.k ? "bg-[var(--lp-ink)] text-[var(--lp-paper)]" : "bg-[var(--lp-card)] text-[var(--lp-ink-2)] hover:bg-[var(--lp-paper-2)]"}`}>
                  {t.label}<span className={`lp-tab ml-1.5 ${t.k === "attention" && (t.n ?? 0) > 0 && tab !== t.k ? "text-[var(--lp-signal)]" : "opacity-70"}`}>{t.n}</span>
                </button>
              ))}
            </div>
            <div className="relative min-w-[200px] flex-1 sm:max-w-[320px]">
              <Search aria-hidden className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--lp-muted)]" />
              <input type="search" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search workflows" placeholder="Search workflows" className="lp-focus h-10 w-full rounded-[3px] border border-[var(--lp-line-strong)] bg-[var(--lp-card)] pl-9 pr-3 text-[14px] placeholder:text-[var(--lp-muted)]" />
            </div>
            {all.length > 30 && <p className="text-[12px] text-[var(--lp-muted)]">Recent runs are checked for the newest 30 workflows.</p>}
          </div>
        )}

        {list.isLoading ? <Skeleton rows={5} />
          : list.isError ? <SectionError onRetry={() => void list.refetch()} error={list.error} />
          : all.length === 0 ? (
            <section className="rounded-[4px] border border-[var(--lp-line)] bg-[var(--lp-card)] px-6 py-10 text-center">
              <span aria-hidden className="mx-auto grid h-12 w-12 place-items-center rounded-[4px] border border-[var(--lp-line)] bg-[var(--lp-paper)] text-[var(--lp-green)]"><Zap className="h-6 w-6" /></span>
              <h2 className="lp-serif mt-4 text-[28px] leading-tight">No workflows yet</h2>
              <p className="mx-auto mt-2 max-w-[48ch] text-[14px] leading-relaxed text-[var(--lp-muted)]">A workflow starts when something happens, such as a candidate reaching a stage or an interview being booked, then carries out your steps in order: send an email, post to Slack, wait, check something or change a status.</p>
              {canManage ? <button type="button" onClick={() => setLocation("/workflows/new")} className={`${btnPrimary} mt-5`}><Plus aria-hidden className="h-4 w-4" />Create your first workflow</button>
                : <p className="mt-4 text-[13px] text-[var(--lp-muted)]">Admins, CEOs and COOs can create workflows.</p>}
            </section>
          ) : shown.length === 0 ? (
            <div className="py-12 text-center">
              <p className="text-[15px]">{tab === "attention" && !needle ? "Nothing needs attention." : "No workflows match."}</p>
              <p className="mt-1 text-[14px] text-[var(--lp-muted)]">{tab === "attention" && !needle ? "No workflow's latest run has failed." : "Try a different word or tab."}</p>
              <button type="button" onClick={() => { setTab("all"); setQ(""); }} className={`${btnOutline} mt-4`}>Show all workflows</button>
            </div>
          ) : (
            <ul className="overflow-hidden rounded-[4px] border border-[var(--lp-line)] bg-[var(--lp-card)]">
              {shown.map((w) => {
                const r = recent.get(w.id); const last = r?.runs[0]; const failed = (r?.runs ?? []).filter((x) => x.status === "failed").length;
                const mine = canEdit(w);
                return (
                  <li key={w.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-x-4 gap-y-3 border-b border-[var(--lp-line)] px-4 py-4 last:border-b-0 sm:grid-cols-[minmax(0,1fr)_auto_auto]">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                        <button type="button" onClick={() => setLocation(`/workflows/${w.id}/edit`)} className="lp-focus truncate rounded-[2px] text-left text-[16px] font-medium text-[var(--lp-ink)] hover:underline">{w.name}</button>
                        {needs(w) && <span className="inline-flex items-center gap-1.5 rounded-[3px] bg-[rgba(200,68,43,0.12)] px-2 py-0.5 text-[12px] font-medium text-[var(--lp-signal)]"><AlertTriangle aria-hidden className="h-3.5 w-3.5" />Last run failed</span>}
                      </div>
                      <p className="mt-1 text-[13px] text-[var(--lp-ink-2)]">{triggerLine(w)}</p>
                      <div className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-2">
                        <StepChain steps={w.steps} />
                        <span className="min-w-0 truncate text-[12px] text-[var(--lp-muted)]">{w.steps.length} step{w.steps.length === 1 ? "" : "s"}{w.steps[0] ? ` · first: ${stepSummary(w.steps[0], jobs.title)}` : ""}</span>
                      </div>
                      <p className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-[12px] text-[var(--lp-muted)]">
                        {r?.loading ? "Checking recent runs…" : r?.error ? "Recent runs could not be loaded." : last ? <><RunPill state={runState(last)} /><span>{formatDistanceToNow(new Date(last.startedAt), { addSuffix: true })}</span>{failed > 0 && <span>· {failed} failed in the last {r!.runs.length}</span>}</> : r ? "Never run" : null}
                      </p>
                    </div>
                    <label className="flex items-center gap-2 pt-0.5 text-[13px] text-[var(--lp-ink-2)] sm:order-none">
                      <Switch className="data-[state=checked]:bg-[var(--lp-green)]" disabled={!mine || toggle.isPending} checked={w.isActive} onCheckedChange={(v) => toggle.mutate({ id: w.id, isActive: v })} aria-label={`${w.name}: ${w.isActive ? "on" : "off"}`} />
                      <span className="w-6">{w.isActive ? "On" : "Off"}</span>
                    </label>
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <button type="button" aria-label={`Actions for ${w.name}`} className="lp-focus grid h-9 w-9 place-items-center rounded-[3px] border border-[var(--lp-line-strong)] bg-[var(--lp-card)] text-[var(--lp-ink-2)] hover:border-[var(--lp-ink)]"><MoreHorizontal aria-hidden className="h-4 w-4" /></button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end" className="lp-root w-52 rounded-[4px] border-[var(--lp-line-strong)] bg-[var(--lp-card)] p-1 shadow-[0_12px_32px_rgba(22,20,15,0.18)]">
                        <DropdownMenuItem className={item} onSelect={() => setLocation(`/workflows/${w.id}/edit`)}><Pencil aria-hidden className={icon} />{mine ? "Edit" : "Open"}</DropdownMenuItem>
                        <DropdownMenuItem className={item} onSelect={() => defer(() => setRunsFor(w))}><History aria-hidden className={icon} />See runs</DropdownMenuItem>
                        {mine && w.triggerType === "manual" && <DropdownMenuItem className={item} disabled={!w.isActive} onSelect={() => defer(() => setRunFor(w))}><Play aria-hidden className={icon} />{w.isActive ? "Run now" : "Run now (switch on first)"}</DropdownMenuItem>}
                        {canManage && <>
                          <DropdownMenuSeparator className="bg-[var(--lp-line)]" />
                          <DropdownMenuItem className={item} disabled={dup.isPending} onSelect={() => dup.mutate(w)}><Copy aria-hidden className={icon} />Duplicate</DropdownMenuItem>
                        </>}
                        {mine && <DropdownMenuItem className={`${item} !text-[var(--lp-signal)]`} onSelect={() => defer(() => setDelFor(w))}><Trash2 aria-hidden className="h-4 w-4" />Delete</DropdownMenuItem>}
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </li>
                );
              })}
            </ul>
          )}
      </div>

      {runsFor && <RunsSheet id={runsFor.id} name={runsFor.name} canStop={canEdit(runsFor)} onClose={() => setRunsFor(null)} />}
      {runFor && <RunDialog wf={runFor} onClose={() => setRunFor(null)} />}
      <AlertDialog open={!!delFor} onOpenChange={(o) => { if (!o) setDelFor(null); }}>
        <AlertDialogContent className="lp-root border-[var(--lp-line-strong)] bg-[var(--lp-paper)] text-[var(--lp-ink)]">
          <AlertDialogHeader>
            <AlertDialogTitle className="lp-serif text-[26px] font-normal">Delete “{delFor?.name}”?</AlertDialogTitle>
            <AlertDialogDescription className="text-[14px] leading-relaxed text-[var(--lp-muted)]">It stops running straight away, and any run that is still in progress is stopped. This cannot be undone.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className={`${btnQuiet} mt-0`}>Keep it</AlertDialogCancel>
            <AlertDialogAction className={btnDanger} onClick={(e) => { e.preventDefault(); if (delFor) del.mutate(delFor.id); }}>{del.isPending ? "Deleting…" : "Delete workflow"}</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </AppShell>
  );
}
