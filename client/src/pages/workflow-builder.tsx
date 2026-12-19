import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useLocation, useRoute } from "wouter";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, ArrowDown, ArrowLeft, ArrowUp, Check, Loader2, Plus, Trash2, Zap } from "lucide-react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { AlertDialog, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Switch } from "@/components/ui/switch";
import { useToast } from "@/hooks/use-toast";
import { apiJson } from "@/lib/queryClient";
import { ApiError } from "@/lib/api";
import { btnDanger, btnPrimary, btnQuiet, hintCls } from "@/components/jobs/jobs-ui";
import { ANY, StepForm, TriggerForm } from "@/components/workflows/step-forms";
import {
  MAX_MAILS, MAX_STEPS, MAX_WAIT_TOTAL, NEW_STEP, STEP_META, STEP_ORDER, TRIGGERS, checkSteps, fmtMinutes, statusLabel, stepSummary, triggerShort,
  useJobTitles, useWorkflowPermissions, type Step, type StepType, type WorkflowRow,
} from "@/components/workflows/workflow-model";
import { useAuth } from "@/hooks/use-auth";

interface Integration { provider: string; personal: boolean; userId: string | null; status: string; isEnabled: boolean; config?: Record<string, any> }

function useWide() {
  const [w, setW] = useState(() => typeof window !== "undefined" && window.matchMedia("(min-width: 1024px)").matches);
  useEffect(() => { const m = window.matchMedia("(min-width: 1024px)"); const f = () => setW(m.matches); m.addEventListener("change", f); return () => m.removeEventListener("change", f); }, []);
  return w;
}

export default function WorkflowBuilderPage() {
  const [match0, params0] = useRoute("/workflows/:id/edit");
  return <WorkflowEditor key={match0 ? params0?.id : "new"} />;
}

type Sel = "trigger" | "overview" | number;
const topBtn = "lp-focus inline-flex h-9 items-center gap-2 rounded-[3px] border border-[var(--lp-line-strong)] bg-[var(--lp-card)] px-3 text-[13px] font-medium text-[var(--lp-ink)] transition-colors hover:border-[var(--lp-ink)] disabled:opacity-50";

function WorkflowEditor() {
  const [, setLocation] = useLocation();
  const [match, params] = useRoute("/workflows/:id/edit");
  const id = match ? params?.id : undefined;
  const { toast } = useToast(); const qc = useQueryClient();
  const { user } = useAuth();
  const { canManage, canEdit } = useWorkflowPermissions();
  const wide = useWide();
  const { jobs, title: jobTitle } = useJobTitles();
  const existingQ = useQuery<WorkflowRow>({ queryKey: [`/api/workflows/${encodeURIComponent(id ?? "")}`], enabled: !!id, staleTime: 0 });
  const existing = existingQ.data;
  const ints = useQuery<Integration[]>({ queryKey: ["/api/integrations"] });

  const [name, setName] = useState(""); const [description, setDescription] = useState("");
  const [isActive, setIsActive] = useState(false);
  const [trigger, setTrigger] = useState("candidate_status_change");
  const [toStatus, setToStatus] = useState(ANY); const [jobId, setJobId] = useState(ANY);
  const [steps, setSteps] = useState<Step[]>([{ ...NEW_STEP.send_email }]);
  const [sel, setSel] = useState<Sel>("overview");
  const [error, setError] = useState<{ text: string; gmail?: boolean } | null>(null);
  const [attempted, setAttempted] = useState(false);
  const [leaving, setLeaving] = useState<string | null>(null);
  const [baseline, setBaseline] = useState<string | null>(id ? null : "");

  const doc = useMemo(() => {
    const triggerConfig: Record<string, string> = {};
    if (trigger === "candidate_status_change" && toStatus !== ANY) triggerConfig.toStatus = toStatus;
    if (jobId !== ANY) triggerConfig.jobId = jobId;
    return { name: name.trim(), description: description.trim() || null, isActive, triggerType: trigger, triggerConfig, steps };
  }, [name, description, isActive, trigger, toStatus, jobId, steps]);
  const docKey = JSON.stringify(doc);

  const hydrated = useRef(false);
  useEffect(() => {
    if (!existing || hydrated.current) return;
    hydrated.current = true;
    setName(existing.name); setDescription(existing.description ?? ""); setIsActive(existing.isActive); setTrigger(existing.triggerType);
    setToStatus(existing.triggerConfig?.toStatus ?? ANY); setJobId(existing.triggerConfig?.jobId ?? ANY); setSteps(existing.steps);
    setBaseline("loading");
  }, [existing]);
  // the baseline is the document as loaded (or as a new workflow starts), so "unsaved changes" is exact
  useEffect(() => { if (baseline === "loading") setBaseline(docKey); }, [baseline, docKey]);
  useEffect(() => { if (baseline === "" && !id) setBaseline(docKey); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const dirty = baseline !== null && baseline !== "loading" && baseline !== docKey;

  const isNew = !id;
  const mine = isNew ? canManage : !!existing && canEdit(existing);
  const locked = !mine;
  const chk = checkSteps(steps);
  const nameBad = !name.trim();
  const problems = [...(nameBad ? ["name"] : []), ...(chk.global ? ["global"] : []), ...chk.issues.map((x, i) => (x ? i : null)).filter((x) => x !== null)] as (string | number)[];
  const valid = problems.length === 0;
  const hasMail = steps.some((s) => s.type === "send_email");
  const creatorIsMe = isNew || existing?.createdBy === user?.id;
  const gmailOk = (ints.data ?? []).some((i) => i.provider === "gmail" && i.personal && i.userId === user?.id && i.status === "connected" && i.isEnabled);

  const save = useMutation({
    mutationFn: () => (id ? apiJson("PATCH", `/api/workflows/${encodeURIComponent(id ?? "")}`, doc) : apiJson("POST", "/api/workflows", doc)),
    onSuccess: () => {
      setBaseline(docKey);
      qc.invalidateQueries({ queryKey: ["/api/workflows"] }); if (id) { qc.invalidateQueries({ queryKey: [`/api/workflows/${encodeURIComponent(id ?? "")}`] }); qc.invalidateQueries({ queryKey: [`/api/workflows/${id}/executions`] }); }
      toast({ title: isNew ? "Workflow created" : "Workflow saved", description: isActive ? "It is switched on." : "It is switched off." });
      window.setTimeout(() => setLocation("/workflows"), 0);
    },
    onError: (e) => setError({ text: e instanceof ApiError ? e.message : "Could not save. Please try again.", gmail: e instanceof ApiError && e.code === "gmail_required" }),
  });
  const doSave = () => {
    if (save.isPending || (!isNew && !dirty)) return;
    setError(null);
    if (!valid) {
      setAttempted(true);
      const first = problems[0];
      setSel(first === "name" ? "overview" : typeof first === "number" ? first : "overview");
      toast({ title: "Fix a few things first", description: nameBad ? "Give the workflow a name." : chk.global ?? "A step needs your attention.", variant: "destructive" });
      return;
    }
    save.mutate();
  };
  const saveRef = useRef(doSave); saveRef.current = doSave;
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") { e.preventDefault(); if (!locked) saveRef.current(); } };
    window.addEventListener("keydown", k); return () => window.removeEventListener("keydown", k);
  }, [locked]);
  useEffect(() => {
    if (!dirty) return;
    const b = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ""; };
    window.addEventListener("beforeunload", b); return () => window.removeEventListener("beforeunload", b);
  }, [dirty]);
  const go = (to: string) => { if (dirty) setLeaving(to); else setLocation(to); };

  const update = (i: number, s: Step) => setSteps((a) => a.map((x, k) => (k === i ? s : x)));
  const move = (i: number, d: number) => { const j = i + d; if (j < 0 || j >= steps.length) return; setSteps((a) => { const n = [...a]; [n[i], n[j]] = [n[j], n[i]]; return n; }); setSel(j); };
  const remove = (i: number) => { setSteps((a) => a.filter((_, k) => k !== i)); setSel("overview"); };
  const add = (t: StepType) => {
    if (steps.length >= MAX_STEPS) return;
    let s: Step = { ...NEW_STEP[t] };
    if (t === "send_email") { const used = new Set(steps.filter((x) => x.type === "send_email").map((x) => (x as { template: string }).template)); const free = ["welcome", "rejection", "talent_pool", "assessment", "onboarding"].find((k) => !used.has(k)); if (free) s = { type: "send_email", template: free }; }
    setSteps((a) => [...a, s]); setSel(steps.length);
  };

  if (id && existingQ.isLoading) return <div className="lp-root fixed inset-0 z-50 grid place-items-center bg-[var(--lp-paper)]"><Loader2 aria-label="Loading" className="h-7 w-7 animate-spin text-[var(--lp-muted)]" /></div>;
  if (id && existingQ.isError) return (
    <div className="lp-root fixed inset-0 z-50 grid place-items-center bg-[var(--lp-paper)] px-6 text-center text-[var(--lp-ink)]">
      <div><p className="lp-serif text-[30px]">This workflow could not be opened</p><p className="mt-2 text-[14px] text-[var(--lp-muted)]">It may have been deleted, or the connection dropped.</p><Link href="/workflows" className={`${btnPrimary} mt-5`}>Back to workflows</Link></div>
    </div>
  );

  const triggerSentence = `${TRIGGERS.find((t) => t.key === trigger)?.label ?? trigger}${trigger === "candidate_status_change" && toStatus !== ANY ? `, to ${statusLabel(toStatus)}` : ""}`;
  const selNode = typeof sel === "number" && !steps[sel] ? "overview" : sel;

  const inspector = (
    <div className="space-y-5">
      {selNode === "trigger" && <>
        <h2 className="lp-serif text-[26px] leading-none">When it starts</h2>
        <TriggerForm trigger={trigger} setTrigger={(v) => { setTrigger(v); if (v !== "candidate_status_change") setToStatus(ANY); }} toStatus={toStatus} setToStatus={setToStatus} jobId={jobId} setJobId={setJobId} jobs={jobs} disabled={locked} />
      </>}
      {typeof selNode === "number" && steps[selNode] && (() => {
        const s = steps[selNode]; const M = STEP_META[s.type];
        return <>
          <div><h2 className="lp-serif text-[26px] leading-none">Step {selNode + 1}</h2><p className="mt-1.5 text-[14px] text-[var(--lp-muted)]">{M.title}</p></div>
          <StepForm key={String(selNode)} s={s} onChange={(n) => update(selNode, n)} jobs={jobs} disabled={locked} issue={attempted || (s.type === "send_email" && !!chk.stepIssue(s) ) ? chk.stepIssue(s) : null} />
          {!locked && (
            <div className="flex flex-wrap gap-2 border-t border-[var(--lp-line)] pt-4">
              <button type="button" className={topBtn} disabled={selNode === 0} onClick={() => move(selNode, -1)}><ArrowUp aria-hidden className="h-4 w-4" />Move up</button>
              <button type="button" className={topBtn} disabled={selNode === steps.length - 1} onClick={() => move(selNode, 1)}><ArrowDown aria-hidden className="h-4 w-4" />Move down</button>
              <button type="button" className={`${topBtn} !text-[var(--lp-signal)]`} onClick={() => remove(selNode)}><Trash2 aria-hidden className="h-4 w-4" />Remove</button>
            </div>
          )}
        </>;
      })()}
      {selNode === "overview" && (
        <>
          <h2 className="lp-serif text-[26px] leading-none">This workflow</h2>
          <ul className="space-y-2.5 text-[14px]">
            {[
              [`Steps`, `${steps.length} of ${MAX_STEPS}`, steps.length > MAX_STEPS || steps.length === 0],
              [`Emails`, `${chk.mails} of ${MAX_MAILS}, each different`, chk.mails > MAX_MAILS],
              [`Time spent waiting`, `${chk.waitTotal ? fmtMinutes(chk.waitTotal) : "none"} of 60 days`, chk.waitTotal > MAX_WAIT_TOTAL],
            ].map(([k, v, bad]) => (
              <li key={k as string} className="flex items-center justify-between gap-3 border-b border-[var(--lp-line)] pb-2.5">
                <span className="text-[var(--lp-ink-2)]">{k}</span>
                <span className={`lp-mono lp-tab text-[13px] ${bad ? "text-[var(--lp-signal)]" : "text-[var(--lp-ink)]"}`}>{v}</span>
              </li>
            ))}
          </ul>
          {hasMail && (
            <div className={`rounded-[4px] border px-3 py-2.5 text-[13px] leading-relaxed ${creatorIsMe && !gmailOk && !ints.isLoading ? "border-[var(--lp-amber)] bg-[#fbf0d6] text-[#6b4a0f]" : "border-[var(--lp-line)] bg-[var(--lp-card)] text-[var(--lp-ink-2)]"}`}>
              {creatorIsMe ? (gmailOk || ints.isLoading ? "Emails go out from your connected Gmail." : <>Emails go out from your Gmail, which is not connected, so this workflow cannot be switched on yet. <Link href="/integrations" className="lp-link font-medium underline">Connect Gmail</Link></>)
                : "Emails go out from the Gmail of the person who made this workflow."}
            </div>
          )}
          {steps.some((s) => s.type === "notify_slack") && <p className="text-[13px] leading-relaxed text-[var(--lp-muted)]">Slack steps post through the Slack connection under <Link href="/integrations" className="lp-link underline">Integrations</Link>.</p>}
          <p className="text-[13px] leading-relaxed text-[var(--lp-muted)]">Select the start or any step on the left to change it. Steps run from top to bottom. Each run is saved, so you can check what happened under Runs.</p>
        </>
      )}
    </div>
  );

  return (
    <div className="lp-root fixed inset-0 z-50 flex flex-col bg-[var(--lp-paper)] text-[var(--lp-ink)]">
      <header className="flex shrink-0 items-center gap-2 border-b border-[var(--lp-line)] bg-[var(--lp-paper)] px-3 py-2.5 sm:gap-3 sm:px-5">
        <button type="button" onClick={() => go("/workflows")} className={`${topBtn} !border-transparent !bg-transparent !px-2 hover:!bg-[rgba(22,20,15,0.06)]`} aria-label="Back to workflows"><ArrowLeft aria-hidden className="h-4 w-4" /><span className="hidden sm:inline">Workflows</span></button>
        <div className="min-w-0 flex-1">
          <p className="lp-serif truncate text-[22px] leading-none sm:text-[26px]">{name.trim() || (isNew ? "New workflow" : "Untitled workflow")}</p>
          <p role="status" className="mt-1 hidden items-center gap-2 text-[12px] text-[var(--lp-muted)] sm:flex">
            {save.isPending ? "Saving…" : locked ? "You can look, but not change this workflow" : dirty ? <><span aria-hidden className="h-[6px] w-[6px] rounded-full bg-[var(--lp-amber)]" />Unsaved changes</> : isNew ? "Not saved yet" : <><span aria-hidden className="h-[6px] w-[6px] rounded-full bg-[var(--lp-green)]" />All changes saved</>}
            {!locked && !valid && attempted && <span className="text-[var(--lp-signal)]">· {problems.length} to fix</span>}
          </p>
        </div>
        <label className="flex items-center gap-2 text-[13px] text-[var(--lp-ink-2)]">
          <Switch className="data-[state=checked]:bg-[var(--lp-green)]" disabled={locked} checked={isActive} onCheckedChange={setIsActive} aria-label="Switch this workflow on" />
          <span className="hidden sm:inline">{isActive ? "On" : "Off"}</span>
        </label>
        {!locked && (
          <button type="button" onClick={doSave} disabled={save.isPending || (!isNew && !dirty)} title="Save (Ctrl+S)" className="lp-focus inline-flex h-9 items-center gap-2 rounded-[3px] bg-[var(--lp-green)] px-4 text-[14px] font-medium text-[var(--lp-paper)] transition-colors hover:bg-[#173d2f] disabled:bg-[rgba(30,77,59,0.45)]">
            {save.isPending ? <><Loader2 aria-hidden className="h-4 w-4 animate-spin" />Saving…</> : isNew ? "Create workflow" : "Save"}
          </button>
        )}
      </header>

      {(locked || error || (isActive && hasMail && creatorIsMe && !gmailOk && !ints.isLoading)) && (
        <div role={error ? "alert" : "note"} className={`shrink-0 border-b px-4 py-2 text-[13px] leading-relaxed sm:px-5 ${error ? "border-[var(--lp-signal)] bg-[rgba(200,68,43,0.07)] text-[var(--lp-ink)]" : "border-[var(--lp-line)] bg-[var(--lp-green-soft)] text-[var(--lp-ink-2)]"}`}>
          {error ? <>{error.text} {error.gmail && (creatorIsMe ? <Link href="/integrations" className="lp-link font-medium underline">Connect Gmail</Link> : "The person who made this workflow needs to connect their Gmail.")}</>
            : locked ? (canManage ? "Only the person who made this workflow, or an admin or CEO, can change what it does." : "You can look at workflows, but only an admin, CEO or COO can change them.")
            : <>This workflow sends email, so it can only be switched on once your Gmail is connected. <Link href="/integrations" className="lp-link font-medium underline">Connect Gmail</Link></>}
        </div>
      )}

      <div className="grid min-h-0 flex-1 grid-cols-1 lg:grid-cols-[minmax(0,1fr)_380px]">
        <main aria-label="Workflow" className="min-h-0 overflow-y-auto bg-[var(--lp-paper-2)] px-4 py-6 sm:px-8">
          <div className="mx-auto w-full max-w-[600px]">
            <div className="mb-7">
              <label htmlFor="wf-name" className="sr-only">Workflow name</label>
              <input id="wf-name" value={name} onChange={(e) => setName(e.target.value)} readOnly={locked} maxLength={200} placeholder="Name this workflow" aria-invalid={(attempted && nameBad) || undefined}
                className={`block w-full rounded-[3px] bg-transparent px-1 py-0.5 -mx-1 text-[28px] font-semibold leading-[1.15] tracking-[-0.01em] outline-none placeholder:text-[rgba(107,102,91,0.6)] focus:bg-[rgba(22,20,15,0.05)] ${attempted && nameBad ? "shadow-[0_0_0_2px_var(--lp-signal)]" : ""}`} />
              {attempted && nameBad && <p role="alert" className="mt-1 text-[13px] text-[var(--lp-signal)]">Give the workflow a name.</p>}
              <label htmlFor="wf-desc" className="sr-only">Description</label>
              <textarea id="wf-desc" value={description} onChange={(e) => setDescription(e.target.value)} readOnly={locked} maxLength={1000} rows={2} placeholder="What is it for? (optional)" className="mt-2 block w-full resize-none rounded-[3px] bg-transparent px-1 py-0.5 -mx-1 text-[15px] leading-relaxed text-[var(--lp-ink-2)] outline-none placeholder:text-[rgba(107,102,91,0.6)] focus:bg-[rgba(22,20,15,0.05)]" />
            </div>

            <ol aria-label="Steps, from start to finish" className="relative">
              <Node n={<Zap aria-hidden className="h-4 w-4" />} label="Starts" selected={selNode === "trigger"} onSelect={() => setSel("trigger")} first>
                <span className="block text-[15px] font-medium text-[var(--lp-ink)]">{triggerSentence}</span>
                <span className="mt-0.5 block text-[13px] text-[var(--lp-muted)]">{jobId === ANY ? "For all jobs" : `For ${jobTitle(jobId) ?? "one job"}`}</span>
              </Node>
              {steps.map((s, i) => {
                const M = STEP_META[s.type]; const Icon = M.icon; const issue = attempted ? chk.issues[i] : null;
                return (
                  <Node key={i} n={<Icon aria-hidden className="h-4 w-4" />} label={`Step ${i + 1}`} selected={selNode === i} onSelect={() => setSel(i)} warn={!!issue} condition={s.type === "condition"}
                    actions={!locked && <>
                      <MiniBtn label="Move step up" disabled={i === 0} onClick={() => move(i, -1)}><ArrowUp aria-hidden className="h-3.5 w-3.5" /></MiniBtn>
                      <MiniBtn label="Move step down" disabled={i === steps.length - 1} onClick={() => move(i, 1)}><ArrowDown aria-hidden className="h-3.5 w-3.5" /></MiniBtn>
                      <MiniBtn label="Remove step" onClick={() => remove(i)}><Trash2 aria-hidden className="h-3.5 w-3.5" /></MiniBtn>
                    </>}>
                    <span className="block text-[13px] text-[var(--lp-muted)]">{M.title}</span>
                    <span className="mt-0.5 block break-words text-[15px] font-medium text-[var(--lp-ink)]">{stepSummary(s, jobTitle)}</span>
                    {s.type === "condition" && <span className="mt-0.5 block text-[12px] text-[var(--lp-muted)]">If not, the run ends here.</span>}
                    {issue && <span role="alert" className="mt-1 flex items-center gap-1.5 text-[13px] text-[var(--lp-signal)]"><AlertTriangle aria-hidden className="h-3.5 w-3.5" />{issue}</span>}
                  </Node>
                );
              })}
              <li className="relative pl-12">
                <span aria-hidden className="absolute bottom-1/2 left-[19px] top-0 w-px bg-[var(--lp-line-strong)]" />
                {!locked && (
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <button type="button" disabled={steps.length >= MAX_STEPS} className="lp-focus flex w-full items-center gap-2 rounded-[4px] border border-dashed border-[var(--lp-line-strong)] bg-transparent px-4 py-3 text-[14px] font-medium text-[var(--lp-green)] transition-colors hover:bg-[var(--lp-card)] disabled:opacity-50">
                        <Plus aria-hidden className="h-4 w-4" />{steps.length >= MAX_STEPS ? `Limit of ${MAX_STEPS} steps reached` : "Add a step"}
                      </button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="start" className="lp-root w-[min(340px,calc(100vw-2rem))] rounded-[4px] border-[var(--lp-line-strong)] bg-[var(--lp-card)] p-1 shadow-[0_12px_32px_rgba(22,20,15,0.18)]">
                      {STEP_ORDER.map((t) => {
                        const M = STEP_META[t]; const off = t === "send_email" && chk.mails >= MAX_MAILS;
                        return (
                          <DropdownMenuItem key={t} disabled={off} onSelect={() => add(t)} className="lp-focus cursor-pointer items-start gap-3 rounded-[3px] px-2.5 py-2 focus:bg-[var(--lp-paper)] data-[disabled]:opacity-50">
                            <M.icon aria-hidden className="mt-0.5 h-4 w-4 shrink-0 text-[var(--lp-green)]" />
                            <span><span className="block text-[14px] text-[var(--lp-ink)]">{M.title}</span><span className="block text-[12px] leading-snug text-[var(--lp-muted)]">{off ? `Only ${MAX_MAILS} emails per workflow.` : M.blurb}</span></span>
                          </DropdownMenuItem>
                        );
                      })}
                    </DropdownMenuContent>
                  </DropdownMenu>
                )}
              </li>
            </ol>
            {attempted && chk.global && <p role="alert" className="mt-4 text-[13px] text-[var(--lp-signal)]">{chk.global}</p>}
            {!attempted && chk.global && steps.length > 0 && <p role="alert" className="mt-4 text-[13px] text-[var(--lp-signal)]">{chk.global}</p>}
            <p className="mt-6 text-[12px] text-[var(--lp-muted)]">{triggerShort(trigger)} · {steps.length} step{steps.length === 1 ? "" : "s"} · runs from top to bottom</p>
          </div>
        </main>

        {wide && <aside aria-label="Details" className="min-h-0 overflow-y-auto border-l border-[var(--lp-line)] bg-[var(--lp-paper)] px-5 py-6">{inspector}</aside>}
      </div>

      {!wide && (
        <Sheet open={selNode !== "overview"} onOpenChange={(o) => { if (!o) setSel("overview"); }}>
          <SheetContent side="bottom" className="lp-root max-h-[88vh] overflow-y-auto rounded-t-[8px] border-[var(--lp-line-strong)] bg-[var(--lp-paper)] px-5 pb-8 pt-6 text-[var(--lp-ink)]">
            <SheetHeader className="sr-only"><SheetTitle>Edit</SheetTitle><SheetDescription>Change this part of the workflow.</SheetDescription></SheetHeader>
            {inspector}
            <button type="button" onClick={() => setSel("overview")} className={`${btnPrimary} mt-6 w-full`}><Check aria-hidden className="h-4 w-4" />Done</button>
          </SheetContent>
        </Sheet>
      )}

      <AlertDialog open={!!leaving} onOpenChange={(o) => { if (!o) setLeaving(null); }}>
        <AlertDialogContent className="lp-root border-[var(--lp-line-strong)] bg-[var(--lp-paper)] text-[var(--lp-ink)]">
          <AlertDialogHeader>
            <AlertDialogTitle className="lp-serif text-[26px] font-normal">Leave without saving?</AlertDialogTitle>
            <AlertDialogDescription className="text-[14px] leading-relaxed text-[var(--lp-muted)]">Your changes to this workflow have not been saved.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <button type="button" className={btnQuiet} onClick={() => setLeaving(null)}>Keep editing</button>
            <button type="button" className={btnDanger} onClick={() => { const to = leaving!; setBaseline(docKey); setLeaving(null); window.setTimeout(() => setLocation(to), 0); }}>Leave</button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

/** One stop on the line. The vertical rule joins it to the stop before and after, so the order reads at a glance. */
function Node({ n, label, selected, onSelect, children, actions, first, warn, condition }: { n: React.ReactNode; label: string; selected: boolean; onSelect: () => void; children: React.ReactNode; actions?: React.ReactNode; first?: boolean; warn?: boolean; condition?: boolean }) {
  return (
    <li className="relative pb-4 pl-12">
      {!first && <span aria-hidden className="absolute -top-0 bottom-auto left-[19px] h-4 w-px -translate-y-full bg-[var(--lp-line-strong)]" />}
      <span aria-hidden className="absolute bottom-0 left-[19px] top-10 w-px bg-[var(--lp-line-strong)]" />
      <span aria-hidden className={`absolute left-0 top-2 grid h-10 w-10 place-items-center rounded-full border ${selected ? "border-[var(--lp-green)] bg-[var(--lp-green)] text-[var(--lp-paper)]" : warn ? "border-[var(--lp-signal)] bg-[var(--lp-card)] text-[var(--lp-signal)]" : "border-[var(--lp-line-strong)] bg-[var(--lp-card)] text-[var(--lp-ink-2)]"}`}>{n}</span>
      <div className={`group relative rounded-[4px] border bg-[var(--lp-card)] transition-colors ${selected ? "border-[var(--lp-green)] shadow-[0_0_0_1px_var(--lp-green)]" : warn ? "border-[var(--lp-signal)]" : "border-[var(--lp-line)] hover:border-[var(--lp-line-strong)]"} ${condition ? "border-l-[3px] border-l-[var(--lp-amber)]" : ""}`}>
        <button type="button" onClick={onSelect} aria-pressed={selected} className="lp-focus block w-full rounded-[4px] px-4 py-3 pr-24 text-left">
          <span className="block text-[12px] font-medium text-[var(--lp-green)]">{label}</span>
          {children}
        </button>
        {actions && <div className="absolute right-2 top-2 flex gap-0.5 opacity-100 sm:opacity-0 sm:transition-opacity sm:group-focus-within:opacity-100 sm:group-hover:opacity-100">{actions}</div>}
      </div>
    </li>
  );
}
function MiniBtn({ label, onClick, disabled, children }: { label: string; onClick: () => void; disabled?: boolean; children: React.ReactNode }) {
  return <button type="button" aria-label={label} title={label} disabled={disabled} onClick={onClick} className="lp-focus grid h-7 w-7 place-items-center rounded-[3px] text-[var(--lp-muted)] hover:bg-[rgba(22,20,15,0.07)] hover:text-[var(--lp-ink)] disabled:opacity-30">{children}</button>;
}
