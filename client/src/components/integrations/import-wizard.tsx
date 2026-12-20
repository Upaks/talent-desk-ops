import { useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { CheckCircle2, FileSpreadsheet, Loader2, Upload, X } from "lucide-react";
import { api, ApiError } from "@/lib/api";
import { refreshCandidates } from "@/lib/candidate-actions";
import { useToast } from "@/hooks/use-toast";
import { btnOutline, btnPrimary, btnQuiet, dialogCls, dialogDescCls, dialogHeaderCls, dialogTitleCls, field, footerCls, hintCls, labelCls } from "@/components/jobs/jobs-ui";

const FIELD_LABELS: Record<string, string> = {
  name: "Full name", firstName: "First name", lastName: "Last name", email: "Email", phone: "Phone",
  location: "Location", skills: "Skills", experienceYears: "Years of experience", expectedSalary: "Expected salary",
};
const NONE = "__none__";

interface PlanItem { externalId: string; name: string; action: string; reason?: string }
interface Plan { ready?: boolean; message?: string; headers?: string[]; mapping?: Record<string, number>; sampleRows?: string[][]; contacts?: number; updates?: number; creates?: number; skipped?: number; truncated?: boolean; planHash?: string; itemsTotal?: number; itemsTruncated?: boolean; items?: PlanItem[]; maxCreates?: number; droppedNoName?: number; duplicatesInFile?: number }

export type ImportSource =
  | { kind: "csv" }
  | { kind: "sheets" }
  | { kind: "connector"; integrationId: string; label: string };

/** Preview first, then import only what the person ticked. The server refuses an import whose preview is out of date. */
export function ImportWizard({ source, open, onClose }: { source: ImportSource; open: boolean; onClose: () => void }) {
  const { toast } = useToast();
  const [file, setFile] = useState<File | null>(null);
  const [sheetUrl, setSheetUrl] = useState("");
  const [tab, setTab] = useState("");
  const [mapping, setMapping] = useState<Record<string, number>>({});
  const [plan, setPlan] = useState<Plan | null>(null);
  const [createNew, setCreateNew] = useState(false);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [jobId, setJobId] = useState<string>(NONE);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const { data: jobs } = useQuery<{ items?: { id: string; title: string }[] } | { id: string; title: string }[]>({ queryKey: ["/api/jobs"], enabled: open });
  const jobList = Array.isArray(jobs) ? jobs : jobs?.items ?? [];

  const base = source.kind === "connector" ? `/api/connectors/${source.integrationId}/import` : `/api/imports/${source.kind}`;
  const fail = (e: unknown) => setError(e instanceof ApiError ? (e.code === "mfa_required" ? "Finish the second sign-in step, then try again." : e.message) : "Something went wrong. Please try again.");

  function body(mode: "preview" | "execute", pickedIds: string[], selectAll: boolean) {
    const common = { mapping, createNew: mode === "execute" && createNew, selectedIds: pickedIds, selectAll, ...(jobId !== NONE && mode === "execute" ? { jobId } : {}), ...(mode === "execute" && plan?.planHash ? { planHash: plan.planHash } : {}) };
    if (source.kind === "csv") {
      const f = new FormData();
      f.append("mapping", JSON.stringify(common.mapping)); f.append("createNew", String(common.createNew)); f.append("selectedIds", JSON.stringify(common.selectedIds)); f.append("selectAll", String(common.selectAll));
      if ("jobId" in common && common.jobId) f.append("jobId", common.jobId);
      if (common.planHash) f.append("planHash", common.planHash);
      f.append("file", file!); // the file goes last so the other fields are read first
      return f;
    }
    if (source.kind === "sheets") return { spreadsheet: sheetUrl.trim(), ...(tab.trim() ? { tab: tab.trim() } : {}), ...common };
    if (mode === "preview") return {}; // the preview call takes no fields
    return { createNew: common.createNew, selectedIds: common.selectedIds, selectAll: common.selectAll, ...("jobId" in common && common.jobId ? { jobId: common.jobId } : {}), ...(common.planHash ? { planHash: common.planHash } : {}) };
  }

  async function preview() {
    setBusy(true); setError(null); setDone(null);
    try {
      const res = await api("POST", `${base}/preview`, body("preview", [], false));
      const p: Plan = await res.json();
      if (p.mapping) setMapping(p.mapping);
      setPlan(p);
      if (p.ready === false) setSawMapping(true);
      if (p.ready !== false) { setPicked(new Set((p.items ?? []).filter((i) => i.action === "create").map((i) => i.externalId))); }
    } catch (e) { fail(e); } finally { setBusy(false); }
  }

  async function run() {
    if (!plan) return;
    setBusy(true); setError(null);
    try {
      const res = await api("POST", `${base}/execute`, body("execute", Array.from(picked), false));
      const r = await res.json();
      setDone(`Done. ${r.updated ?? 0} updated, ${r.created ?? 0} added.`);
      setPlan(null);
      refreshCandidates();
      toast({ title: "Import finished" });
    } catch (e) { fail(e); if (e instanceof ApiError && e.status === 409) setPlan(null); } finally { setBusy(false); }
  }

  const canPreview = source.kind === "csv" ? !!file : source.kind === "sheets" ? sheetUrl.trim().length >= 10 : true;
  const creates = (plan?.items ?? []).filter((i) => i.action === "create");
  const columns = plan?.headers ?? [];
  const reset = () => { setJobId(NONE); setMapping({}); setPlan(null); setError(null); setDone(null); setFile(null); setPicked(new Set()); setCreateNew(false); };

  const [drag, setDrag] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const [sawMapping, setSawMapping] = useState(false);
  const title = source.kind === "csv" ? "Import from a CSV file" : source.kind === "sheets" ? "Import from Google Sheets" : `Import from ${source.label}`;
  const mapping_ = plan?.ready === false;
  const review = !!plan && plan.ready !== false;
  const steps = [source.kind === "connector" ? "Start" : "Choose source", ...(sawMapping || mapping_ ? ["Match columns"] : []), "Review"];
  const at = done ? steps.length : review ? steps.length - 1 : mapping_ ? 1 : 0;
  const pick = (f: File | undefined | null) => { if (f && !/\.csv$/i.test(f.name)) { setError("Choose a file that ends in .csv."); if (fileRef.current) fileRef.current.value = ""; return; } if (f) { setFile(f); setPlan(null); setMapping({}); setSawMapping(false); setError(null); setDone(null); } };
  const close = () => { reset(); setSawMapping(false); onClose(); };
  const newCount = creates.length;
  const addable = createNew ? picked.size : 0;

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o && !busy) close(); }}>
      <DialogContent className={`${dialogCls} max-w-[680px]`} onDragOver={(e) => e.preventDefault()} onDrop={(e) => e.preventDefault()}>
        <DialogHeader className={dialogHeaderCls}>
          <DialogTitle className={dialogTitleCls}>{title}</DialogTitle>
          <DialogDescription className={dialogDescCls}>You see exactly what will change before anything is saved. People you already have are updated. New people are only added if you tick them.</DialogDescription>
          <ol aria-label="Progress" className="flex flex-wrap items-center gap-x-2 gap-y-1 pt-2 text-[13px]">
            {steps.map((label, n) => (
              <li key={label} aria-current={n === at ? "step" : undefined} className="flex items-center gap-2">
                {n > 0 && <span aria-hidden className="h-px w-5 bg-[var(--lp-line-strong)]" />}
                <span className={`grid h-5 w-5 place-items-center rounded-full text-[11px] font-semibold ${n < at ? "bg-[var(--lp-green)] text-[var(--lp-paper)]" : n === at ? "border border-[var(--lp-ink)] text-[var(--lp-ink)]" : "border border-[var(--lp-line-strong)] text-[var(--lp-muted)]"}`}>{n < at ? "✓" : n + 1}</span>
                <span className={n === at ? "font-medium text-[var(--lp-ink)]" : "text-[var(--lp-muted)]"}>{label}</span>
              </li>
            ))}
          </ol>
        </DialogHeader>

        <div className="min-h-0 flex-1 overflow-y-auto px-6 py-5">
          {done ? (
            <div className="py-6 text-center">
              <CheckCircle2 aria-hidden className="mx-auto h-9 w-9 text-[var(--lp-green)]" />
              <p className="lp-serif mt-3 text-[28px] leading-tight text-[var(--lp-ink)]">Import finished</p>
              <p role="status" className="mt-1 text-[14px] text-[var(--lp-muted)]">{done.replace(/^Done\.\s*/, "")}</p>
            </div>
          ) : (
            <div className="space-y-6">
              {review && source.kind !== "connector" && (
                <div className="flex items-center justify-between gap-3 rounded-[4px] border border-[var(--lp-line)] bg-[var(--lp-card)] px-4 py-2.5 text-[14px]">
                  <span className="min-w-0 truncate text-[var(--lp-ink-2)]">{source.kind === "csv" ? file?.name : sheetUrl}</span>
                  <button type="button" onClick={() => { setPlan(null); setSawMapping(false); }} className="lp-focus lp-link shrink-0 font-medium text-[var(--lp-green)]">Change</button>
                </div>
              )}

              {!review && source.kind === "csv" && (
                <div className="relative">
                  <span className={labelCls}>CSV file</span>
                  <input ref={fileRef} id="csvfile" aria-label="CSV file" type="file" accept=".csv,text/csv" className="sr-only" onChange={(e) => pick(e.target.files?.[0])} />
                  <div onDragOver={(e) => { e.preventDefault(); setDrag(true); }} onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDrag(false); }} onDrop={(e) => { e.preventDefault(); setDrag(false); pick(e.dataTransfer.files?.[0]); }}
                    className={`rounded-[4px] border border-dashed px-5 py-7 text-center transition-colors ${drag ? "border-[var(--lp-green)] bg-[var(--lp-green-soft)]" : "border-[var(--lp-line-strong)] bg-[var(--lp-card)]"}`}>
                    {file ? (
                      <div className="flex items-center justify-center gap-3 text-left">
                        <FileSpreadsheet aria-hidden className="h-7 w-7 shrink-0 text-[var(--lp-green)]" />
                        <div className="min-w-0"><p className="truncate text-[14px] font-medium text-[var(--lp-ink)]">{file.name}</p><p className="text-[12px] text-[var(--lp-muted)]">{file.size < 1024 * 1024 ? `${Math.max(1, Math.round(file.size / 1024))} KB` : `${(file.size / 1024 / 1024).toFixed(1)} MB`}</p></div>
                        <button type="button" onClick={() => { setFile(null); setPlan(null); setMapping({}); setSawMapping(false); if (fileRef.current) fileRef.current.value = ""; }} aria-label="Remove file" className="lp-focus grid h-8 w-8 place-items-center rounded-[3px] text-[var(--lp-muted)] hover:bg-[rgba(22,20,15,0.06)] hover:text-[var(--lp-ink)]"><X aria-hidden className="h-4 w-4" /></button>
                      </div>
                    ) : (
                      <>
                        <Upload aria-hidden className="mx-auto h-6 w-6 text-[var(--lp-muted)]" />
                        <p className="mt-2 text-[14px] text-[var(--lp-ink)]">Drop a CSV file here, or</p>
                        <button type="button" onClick={() => fileRef.current?.click()} className={`${btnOutline} mt-2`}>Choose a file</button>
                      </>
                    )}
                  </div>
                  <p className={hintCls}>The first row must hold the column names. You can match them to HireOS fields in the next step if needed.</p>
                </div>
              )}

              {!review && source.kind === "sheets" && (
                <div className="space-y-4">
                  <div><label htmlFor="sheet" className={labelCls}>Spreadsheet link</label><input id="sheet" className={field} value={sheetUrl} onChange={(e) => { setSheetUrl(e.target.value); setPlan(null); setMapping({}); setSawMapping(false); }} placeholder="https://docs.google.com/spreadsheets/d/…" /><p className={hintCls}>Paste the address of a sheet your connected Google account can open.</p></div>
                  <div><label htmlFor="tab" className={labelCls}>Tab name (optional)</label><input id="tab" className={field} value={tab} onChange={(e) => { setTab(e.target.value); setPlan(null); setMapping({}); setSawMapping(false); }} /><p className={hintCls}>Leave blank to use the first tab.</p></div>
                </div>
              )}

              {source.kind === "connector" && !plan && (
                <p className="rounded-[4px] border border-[var(--lp-line)] bg-[var(--lp-card)] px-4 py-3 text-[14px] leading-relaxed text-[var(--lp-ink-2)]">HireOS will read your {source.label} data and show you a preview. Nothing is saved yet.</p>
              )}

              {mapping_ && (
                <section aria-label="Match columns" className="rounded-[4px] border border-[var(--lp-line)] bg-[var(--lp-card)]">
                  <p className="border-b border-[var(--lp-line)] px-4 py-3 text-[14px] leading-relaxed text-[var(--lp-ink-2)]">{plan?.message ?? "Tell us which column holds what."}</p>
                  <div className="divide-y divide-[var(--lp-line)]">
                    {Object.keys(FIELD_LABELS).map((f) => (
                      <div key={f} className="grid grid-cols-[1fr_1.3fr] items-center gap-3 px-4 py-2">
                        <label htmlFor={`map-${f}`} className="text-[14px] text-[var(--lp-ink)]">{FIELD_LABELS[f]}{f === "email" && <span className="text-[var(--lp-signal)]"> (required)</span>}</label>
                        <select id={`map-${f}`} value={mapping[f] === undefined ? NONE : String(mapping[f])} onChange={(e) => setMapping((m) => { const n = { ...m }; if (e.target.value === NONE) delete n[f]; else n[f] = Number(e.target.value); return n; })}
                          className="lp-focus h-10 w-full rounded-[3px] border border-[var(--lp-line-strong)] bg-[var(--lp-paper)] px-2 text-[14px] text-[var(--lp-ink)]">
                          <option value={NONE}>Not in this file</option>
                          {columns.map((h, k) => <option key={k} value={String(k)}>{h || `Column ${k + 1}`}</option>)}
                        </select>
                      </div>
                    ))}
                  </div>
                </section>
              )}

              {review && plan && (
                <section aria-label="Preview" className="space-y-5">
                  <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-[4px] border border-[var(--lp-line)] bg-[var(--lp-line)] sm:grid-cols-4">
                    {[["People found", plan.contacts ?? 0], ["To update", plan.updates ?? 0], ["New", plan.creates ?? 0], ["Skipped", plan.skipped ?? 0]].map(([k, v]) => (
                      <div key={k as string} className="bg-[var(--lp-card)] px-4 py-3">
                        <dt className="text-[12px] text-[var(--lp-muted)]">{k}</dt>
                        <dd className="lp-serif lp-tab text-[30px] leading-tight text-[var(--lp-ink)]">{v as number}</dd>
                      </div>
                    ))}
                  </dl>
                  {plan.truncated && <p className="text-[13px] text-[#8a5a12]">Only the first part of a very large list was read.</p>}
                  {plan.itemsTruncated && <p className="text-[13px] text-[#8a5a12]">Only the first {plan.items?.length} people are listed below, so only those can be added in this run. Run the import again for the rest.</p>}
                  {(plan.updates ?? 0) > 0 && <p className="text-[14px] text-[var(--lp-ink-2)]">{plan.updates} {plan.updates === 1 ? "person you already have will" : "people you already have will"} be updated.</p>}

                  <div>
                    <label className="flex cursor-pointer items-start gap-3 text-[14px] text-[var(--lp-ink)]">
                      <input type="checkbox" checked={createNew} onChange={(e) => setCreateNew(e.target.checked)} className="mt-1 h-4 w-4 accent-[var(--lp-green)]" />
                      <span>Also add new people<span className="block text-[13px] text-[var(--lp-muted)]">{newCount === 0 ? "There is nobody new in this list." : `${newCount} ${newCount === 1 ? "person is" : "people are"} new. Tick the ones to add.`}</span></span>
                    </label>
                    {createNew && (
                      <div className="mt-3 space-y-4">
                        <div className="rounded-[4px] border border-[var(--lp-line)] bg-[var(--lp-card)]">
                          {creates.length === 0 ? <p className="px-4 py-3 text-[14px] text-[var(--lp-muted)]">Nobody new to add.</p> : (
                            <>
                              <div className="flex items-center justify-between border-b border-[var(--lp-line)] px-4 py-2 text-[13px]">
                                <span className="text-[var(--lp-muted)]">{picked.size} of {creates.length} ticked</span>
                                <span className="flex gap-3">
                                  <button type="button" onClick={() => setPicked(new Set(creates.map((c) => c.externalId)))} className="lp-focus lp-link font-medium text-[var(--lp-green)]">Tick all</button>
                                  <button type="button" onClick={() => setPicked(new Set())} className="lp-focus lp-link font-medium text-[var(--lp-green)]">Clear</button>
                                </span>
                              </div>
                              <ul className="max-h-56 divide-y divide-[var(--lp-line)] overflow-y-auto">
                                {creates.map((c) => (
                                  <li key={c.externalId}>
                                    <label className="flex cursor-pointer items-center gap-3 px-4 py-2 text-[14px] hover:bg-[var(--lp-paper)]">
                                      <input type="checkbox" checked={picked.has(c.externalId)} onChange={(e) => setPicked((p) => { const n = new Set(p); if (e.target.checked) n.add(c.externalId); else n.delete(c.externalId); return n; })} className="h-4 w-4 accent-[var(--lp-green)]" />
                                      <span className="truncate">{c.name}</span>
                                    </label>
                                  </li>
                                ))}
                              </ul>
                            </>
                          )}
                        </div>
                        <div>
                          <label htmlFor="imp-job" className={labelCls}>Attach new people to a job (optional)</label>
                          <select id="imp-job" value={jobId} onChange={(e) => setJobId(e.target.value)} className="lp-focus h-11 w-full rounded-[3px] border border-[var(--lp-line-strong)] bg-[var(--lp-card)] px-3 text-[14px] text-[var(--lp-ink)]">
                            <option value={NONE}>No job</option>
                            {jobList.map((j) => <option key={j.id} value={j.id}>{j.title}</option>)}
                          </select>
                        </div>
                      </div>
                    )}
                  </div>

                  {(plan.items ?? []).some((i) => i.action === "skip") && (
                    <details className="rounded-[4px] border border-[var(--lp-line)] bg-[var(--lp-card)] px-4 py-2.5 text-[13px]">
                      <summary className="lp-focus cursor-pointer rounded-[2px] font-medium text-[var(--lp-ink-2)]">Why some rows are skipped</summary>
                      <ul className="mt-2 space-y-1 text-[var(--lp-muted)]">{(plan.items ?? []).filter((i) => i.action === "skip").slice(0, 30).map((i) => <li key={i.externalId}><span className="text-[var(--lp-ink-2)]">{i.name}:</span> {i.reason}</li>)}</ul>
                    </details>
                  )}
                </section>
              )}

              {error && <p role="alert" className="rounded-[4px] border border-[var(--lp-signal)] bg-[rgba(200,68,43,0.07)] px-4 py-3 text-[14px] text-[var(--lp-ink)]">{error}</p>}
            </div>
          )}
        </div>

        <div className={footerCls}>
          {done ? (
            <>
              <button type="button" onClick={() => { reset(); setSawMapping(false); }} className={btnQuiet}>Import another</button>
              <button type="button" onClick={close} className={btnPrimary}>Done</button>
            </>
          ) : (
            <>
              <button type="button" onClick={close} disabled={busy} className={btnQuiet}>Cancel</button>
              {!review && <button type="button" onClick={preview} disabled={busy || !canPreview} className={btnPrimary}>{busy && <Loader2 aria-hidden className="h-4 w-4 animate-spin" />}{mapping_ ? "Show preview" : "Preview"}</button>}
              {review && plan && <button type="button" onClick={run} disabled={busy || (!(plan.updates ?? 0) && !addable)} className={btnPrimary}>{busy && <Loader2 aria-hidden className="h-4 w-4 animate-spin" />}Import now</button>}
            </>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
