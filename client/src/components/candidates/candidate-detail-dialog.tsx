import { useEffect, useRef, useState } from "react";
import { format } from "date-fns";
import { ExternalLink, Loader2, MapPin, Mail, Phone, Upload, X } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import CandidateApplication from "./candidate-application";
import { useMutation, useQuery } from "@tanstack/react-query";
import { apiJson, apiRequest } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/hooks/use-auth";
import type { Candidate } from "@/types";
import { canDecideCandidates, canEditCandidates, getStatusDisplay, statusOptions } from "@/lib/candidate-status";
import { availableActions } from "@/lib/candidate-rules";
import { refreshCandidates } from "@/lib/candidate-actions";
import CommentsSection from "../comments/comments-section";
import { btnOutline, btnPrimary, dialogCls, field, footerCls, hintCls, labelCls } from "@/components/jobs/jobs-ui";
import { useActionHost } from "./action-dialogs";
import CandidateActionsMenu from "./candidate-actions-menu";
import CandidateEmails from "./candidate-emails";
import CandidateErase from "./candidate-erase";
import { Avatar, Match, StagePill } from "./candidate-ui";

const PIPELINE_ALL = statusOptions().filter((s) => !["talent_pool", "offer_sent", "offer_accepted", "rejected"].includes(s.value));
const errText = (e: unknown) => (e instanceof Error ? e.message : "Something went wrong");
const httpsOnly = (u?: string | null) => (u && /^https:\/\//i.test(u) ? u : null);

const tabCls = "lp-focus rounded-none border-b-2 border-transparent bg-transparent px-1 pb-2.5 pt-1 text-[14px] font-medium text-[var(--lp-muted)] shadow-none data-[state=active]:border-[var(--lp-green)] data-[state=active]:bg-transparent data-[state=active]:text-[var(--lp-ink)] data-[state=active]:shadow-none";
const area = `${field} h-auto py-2.5 leading-relaxed`;

function Block({ title, children, aside }: { title: string; children: React.ReactNode; aside?: React.ReactNode }) {
  return (
    <section className="border-t border-[var(--lp-line)] pt-4 first:border-t-0 first:pt-0">
      <div className="mb-2 flex items-center justify-between gap-2"><h3 className="text-[13px] font-medium text-[var(--lp-muted)]">{title}</h3>{aside}</div>
      {children}
    </section>
  );
}

export default function CandidateDetailDialog({ candidateId, isOpen, onClose }: { candidateId: string | null; isOpen: boolean; onClose: () => void }) {
  const { toast } = useToast();
  const { user } = useAuth();
  const canEdit = canEditCandidates(user?.role);
  const canDecide = canDecideCandidates(user?.role);
  const canErase = ["admin", "ceo", "coo"].includes(user?.role ?? ""); // privacy requests: the database checks this too
  // finishing an interview round is a decision step: directors and above only
  const PIPELINE = canDecide ? PIPELINE_ALL : PIPELINE_ALL.filter((s) => !s.value.endsWith("_completed") || s.value === "assessment_completed");
  const { start, host } = useActionHost();

  const { data: c, isLoading } = useQuery<Candidate>({ queryKey: [`/api/candidates/${candidateId}`], enabled: isOpen && !!candidateId, staleTime: 0 });

  // editable copy of the candidate's details
  const [f, setF] = useState({ name: "", email: "", phone: "", location: "", experienceYears: "", expectedSalary: "", notes: "", skills: [] as string[], status: "" });
  const [skillInput, setSkillInput] = useState("");
  useEffect(() => {
    if (!c) return;
    setF({ name: c.name, email: c.email, phone: c.phone ?? "", location: c.location ?? "", experienceYears: c.experienceYears != null ? String(c.experienceYears) : "", expectedSalary: c.expectedSalary ?? "", notes: c.notes ?? "", skills: c.skills ?? [], status: c.status });
  }, [c?.id]); // only when another candidate loads: a background refresh must not wipe unsaved typing
  // the stage can also change through an action window; follow it unless the person is mid-edit on the stage field
  useEffect(() => { if (c) setF((p) => ({ ...p, status: c.status })); }, [c?.status]);

  const dirty = !!c && (
    f.name !== c.name || f.email !== c.email || f.phone !== (c.phone ?? "") || f.location !== (c.location ?? "") ||
    f.experienceYears !== (c.experienceYears != null ? String(c.experienceYears) : "") || (c.expectedSalary !== undefined && f.expectedSalary !== (c.expectedSalary ?? "")) ||
    f.notes !== (c.notes ?? "") || f.status !== c.status || f.skills.join("\u0000") !== (c.skills ?? []).join("\u0000")
  );

  const save = useMutation({
    mutationFn: async () => {
      const exp = f.experienceYears.trim() === "" ? null : Number(f.experienceYears);
      if (exp !== null && (!Number.isInteger(exp) || exp < 0 || exp > 80)) throw new Error("Experience must be a whole number of years (0 to 80)");
      const body: Record<string, unknown> = { name: f.name.trim(), email: f.email.trim(), phone: f.phone.trim() || null, location: f.location.trim() || null, experienceYears: exp, notes: f.notes.trim() || null, skills: f.skills };
      if (c && c.expectedSalary !== undefined) body.expectedSalary = f.expectedSalary.trim() || null; // directors and above only see this field
      if (f.status !== c?.status && PIPELINE.some((s) => s.value === f.status)) body.status = f.status;
      return apiJson("PATCH", `/api/candidates/${candidateId}`, body);
    },
    onSuccess: (saved: any) => {
      // the server trims and lowercases some values: adopt what it stored so the form is not left "unsaved"
      if (saved && typeof saved === "object") setF((p) => ({ ...p, name: saved.name ?? p.name, email: saved.email ?? p.email, phone: saved.phone ?? "", location: saved.location ?? "", notes: saved.notes ?? "" }));
      refreshCandidates(candidateId ?? undefined); toast({ title: "Candidate updated" });
    },
    onError: (e) => toast({ title: "Could not save", description: errText(e), variant: "destructive" }),
  });

  // ---- résumé ----------------------------------------------------------------------------------
  const fileRef = useRef<HTMLInputElement>(null);
  // the tab is opened inside the click (browsers block pop-ups opened later), then pointed at the 60-second link
  const tabRef = useRef<Window | null>(null);
  const openResume = useMutation({
    mutationFn: async () => (await apiJson<{ url: string }>("GET", `/api/candidates/${candidateId}/resume`)).url,
    onSuccess: (url) => {
      if (/^https:\/\//i.test(url) && tabRef.current) { tabRef.current.opener = null; tabRef.current.location.href = url; }
      else { tabRef.current?.close(); toast({ title: "Résumé not available", variant: "destructive" }); }
    },
    onError: (e) => { tabRef.current?.close(); toast({ title: "Résumé not available", description: errText(e), variant: "destructive" }); },
  });
  const upload = useMutation({
    mutationFn: async (file: File) => {
      if (file.size > 5 * 1024 * 1024) throw new Error("The résumé must be smaller than 5 MB");
      const body = new FormData(); body.append("resume", file);
      await apiRequest("POST", `/api/candidates/${candidateId}/resume`, body);
    },
    onSuccess: () => { refreshCandidates(candidateId ?? undefined); toast({ title: "Résumé uploaded" }); if (fileRef.current) fileRef.current.value = ""; },
    onError: (e) => toast({ title: "Upload failed", description: errText(e), variant: "destructive" }),
  });

  // ---- assessment (HiPeople) -------------------------------------------------------------------
  const [a, setA] = useState({ score: "", percentile: "", link: "" });
  useEffect(() => { const x = c?.assessment; setA({ score: x?.score ?? "", percentile: x?.percentile ?? "", link: x?.link ?? "" }); }, [c?.id]);
  const saveAssessment = useMutation({
    mutationFn: async () => {
      const num = (s: string, max: number, what: string) => { if (s.trim() === "") return null; const n = Number(s); if (!Number.isFinite(n) || n < 0 || n > max) throw new Error(`${what} must be a number from 0 to ${max}`); return n; };
      const l = a.link.trim();
      if (l && !httpsOnly(l)) throw new Error("The assessment link must start with https://");
      return apiJson("PUT", `/api/candidates/${candidateId}/assessment`, { score: num(a.score, 9999, "Score"), percentile: num(a.percentile, 100, "Percentile"), link: l || null });
    },
    onSuccess: () => { refreshCandidates(candidateId ?? undefined); toast({ title: "Assessment saved" }); },
    onError: (e) => toast({ title: "Could not save assessment", description: errText(e), variant: "destructive" }),
  });

  // ---- AI -----------------------------------------------------------------------------------------
  const ai = useMutation({
    mutationFn: async (what: "parse-resume" | "match") => apiJson("POST", `/api/ai/candidates/${candidateId}/${what}`, {}),
    onSuccess: () => { refreshCandidates(candidateId ?? undefined); toast({ title: "Done" }); },
    onError: (e) => toast({ title: "The AI step did not work", description: errText(e), variant: "destructive" }),
  });
  const parsed = c?.parsedResume?.parsed, match = c?.parsedResume?.match;

  const addSkill = () => { const s = skillInput.trim().slice(0, 100); if (s && f.skills.length < 20 && !f.skills.includes(s)) setF({ ...f, skills: [...f.skills, s] }); setSkillInput(""); };
  const locked = !canEdit || c?.status === "rejected";
  const ext = httpsOnly(c?.resumeLink);
  const can = c ? availableActions(c, user?.role) : null;
  const actionCandidate = c ? { id: c.id, name: c.name, email: c.email, status: c.status, jobTitle: c.job?.title } : null;

  return (
    <>
      <Dialog open={isOpen} onOpenChange={(o) => { if (!o) onClose(); }}>
        <DialogContent className={`${dialogCls} sm:max-w-[1040px]`}>
          <DialogHeader className="space-y-3 border-b border-[var(--lp-line)] px-6 pb-4 pr-14 pt-6 text-left">
            <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
              <div className="flex min-w-0 items-center gap-4">
                <Avatar name={c?.name ?? "?"} size={52} />
                <div className="min-w-0">
                  <DialogTitle className="lp-serif truncate text-[34px] font-normal leading-[1.05] tracking-normal">{c?.name ?? "Candidate"}</DialogTitle>
                  <DialogDescription className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] text-[var(--lp-muted)]">
                    {c ? <><StagePill status={c.status} /><span>{c.job?.title ?? "No job attached"}</span><span>Applied {format(new Date(c.createdAt), "d MMM yyyy")}</span></> : "Loading"}
                  </DialogDescription>
                </div>
              </div>
              {c && can && actionCandidate && (
                <div className="flex shrink-0 items-center gap-2">
                  {can.interview && <button type="button" className={btnPrimary + " !h-10"} onClick={() => start("interview", actionCandidate)}>Interview</button>}
                  {(can.interview || can["talent-pool"] || can.reject || can.reopen) && (
                    <CandidateActionsMenu candidate={actionCandidate} onView={() => undefined} onAction={start} hideView />
                  )}
                </div>
              )}
            </div>
          </DialogHeader>

          {isLoading ? <div className="flex justify-center py-16"><Loader2 aria-label="Loading" className="h-6 w-6 animate-spin text-[var(--lp-muted)]" /></div>
            : !c ? <p role="alert" className="py-14 text-center text-[var(--lp-signal)]">This candidate could not be loaded.</p> : (
            <Tabs defaultValue="details" className="flex min-h-0 flex-1 flex-col">
              <TabsList className="h-auto justify-start gap-6 rounded-none border-b border-[var(--lp-line)] bg-transparent px-6 pb-0 pt-3">
                <TabsTrigger value="details" className={tabCls}>Profile</TabsTrigger>
                <TabsTrigger value="application" className={tabCls}>Application</TabsTrigger>
                <TabsTrigger value="assessment" className={tabCls}>Assessment</TabsTrigger>
                <TabsTrigger value="ai" className={tabCls}>AI insights</TabsTrigger>
                {canEdit && <TabsTrigger value="emails" className={tabCls}>Emails</TabsTrigger>}
                <TabsTrigger value="comments" className={tabCls}>Comments</TabsTrigger>
              </TabsList>

              <div className="min-h-0 flex-1 overflow-y-auto">
                <TabsContent value="details" className="mt-0 px-6 py-6">
                  <div className="grid gap-x-10 gap-y-8 lg:grid-cols-[minmax(0,1fr)_320px]">
                    <div className="min-w-0 space-y-5">
                      <div className="grid gap-4 sm:grid-cols-2">
                        <div><label htmlFor="cd-name" className={labelCls}>Name</label><Input id="cd-name" className={field} value={f.name} maxLength={300} disabled={locked} onChange={(e) => setF({ ...f, name: e.target.value })} /></div>
                        <div><label htmlFor="cd-email" className={labelCls}>Email</label><Input id="cd-email" type="email" className={field} value={f.email} maxLength={320} disabled={locked} onChange={(e) => setF({ ...f, email: e.target.value })} /></div>
                        <div><label htmlFor="cd-phone" className={labelCls}>Phone</label><Input id="cd-phone" className={field} value={f.phone} maxLength={50} disabled={locked} onChange={(e) => setF({ ...f, phone: e.target.value })} /></div>
                        <div><label htmlFor="cd-loc" className={labelCls}>Location</label><Input id="cd-loc" className={field} value={f.location} maxLength={300} disabled={locked} onChange={(e) => setF({ ...f, location: e.target.value })} /></div>
                        <div><label htmlFor="cd-exp" className={labelCls}>Experience (years)</label><Input id="cd-exp" inputMode="numeric" className={field} value={f.experienceYears} disabled={locked} onChange={(e) => setF({ ...f, experienceYears: e.target.value })} /></div>
                        {c.expectedSalary !== undefined && <div><label htmlFor="cd-sal" className={labelCls}>Expected salary</label><Input id="cd-sal" className={field} value={f.expectedSalary} maxLength={100} disabled={locked} onChange={(e) => setF({ ...f, expectedSalary: e.target.value })} /></div>}
                        {canEdit && !locked && PIPELINE.some((s) => s.value === c.status) && (
                          <div className="sm:col-span-2">
                            <label htmlFor="cd-status" className={labelCls}>Stage</label>
                            <select id="cd-status" value={f.status} onChange={(e) => setF({ ...f, status: e.target.value })} className={`${field} lp-focus`}>
                              {PIPELINE.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
                            </select>
                            <p className={hintCls}>Changing the stage here only updates the record. It does not email the candidate. To invite someone, use “Invite to interview”.</p>
                          </div>
                        )}
                      </div>

                      <div>
                        <span id="cd-skills" className={labelCls}>Skills</span>
                        <ul className="mb-2 flex flex-wrap gap-1.5">
                          {f.skills.map((s) => (
                            <li key={s} className="inline-flex items-center gap-1 rounded-[3px] border border-[var(--lp-line-strong)] bg-[var(--lp-card)] py-1 pl-2 pr-1 text-[13px] text-[var(--lp-ink-2)]">
                              {s}{!locked && <button type="button" aria-label={`Remove ${s}`} onClick={() => setF({ ...f, skills: f.skills.filter((x) => x !== s) })} className="lp-focus rounded-[2px] p-0.5 text-[var(--lp-muted)] hover:text-[var(--lp-ink)]"><X aria-hidden className="h-3.5 w-3.5" /></button>}
                            </li>
                          ))}
                          {f.skills.length === 0 && <li className="text-[14px] text-[var(--lp-muted)]">No skills listed</li>}
                        </ul>
                        {!locked && (
                          <div className="flex gap-2">
                            <Input value={skillInput} aria-label="Add a skill" className={field} placeholder="Add a skill and press Enter" onChange={(e) => setSkillInput(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addSkill(); } }} />
                            <button type="button" className={btnOutline + " !h-11 shrink-0"} onClick={addSkill}>Add</button>
                          </div>
                        )}
                      </div>

                      <div><label htmlFor="cd-notes" className={labelCls}>Notes</label><Textarea id="cd-notes" rows={5} className={`${area} min-h-[110px]`} value={f.notes} maxLength={50000} disabled={locked} onChange={(e) => setF({ ...f, notes: e.target.value })} /></div>
                    </div>

                    <aside className="min-w-0 space-y-5 lg:border-l lg:border-[var(--lp-line)] lg:pl-8" aria-label="Summary">
                      <Block title="Contact">
                        <ul className="space-y-1.5 text-[14px] text-[var(--lp-ink-2)]">
                          <li className="flex items-center gap-2 break-all"><Mail aria-hidden className="h-4 w-4 shrink-0 text-[var(--lp-muted)]" />{c.email}</li>
                          {c.phone && <li className="flex items-center gap-2"><Phone aria-hidden className="h-4 w-4 shrink-0 text-[var(--lp-muted)]" />{c.phone}</li>}
                          {c.location && <li className="flex items-center gap-2"><MapPin aria-hidden className="h-4 w-4 shrink-0 text-[var(--lp-muted)]" />{c.location}</li>}
                        </ul>
                      </Block>
                      <Block title="Job match"><Match value={c.matchScore} wide /></Block>
                      <Block title="Résumé">
                        <div className="flex flex-wrap items-center gap-2">
                          {c.hasResumeFile && <button type="button" className={btnOutline} disabled={openResume.isPending} onClick={() => { tabRef.current = window.open("", "_blank"); if (!tabRef.current) { toast({ title: "Allow pop-ups to open the résumé", description: "Your browser blocked the new tab.", variant: "destructive" }); return; } openResume.mutate(); }}>{openResume.isPending ? <Loader2 aria-hidden className="h-4 w-4 animate-spin" /> : <ExternalLink aria-hidden className="h-4 w-4" />}Open résumé</button>}
                          {ext && <a href={ext} target="_blank" rel="noopener noreferrer" className="lp-focus text-[14px] font-medium text-[var(--lp-green)] underline underline-offset-2">External résumé link</a>}
                          {!c.hasResumeFile && !ext && <span className="text-[14px] text-[var(--lp-muted)]">No résumé on file</span>}
                        </div>
                        {canEdit && (
                          <div className="mt-3 space-y-2">
                            <input ref={fileRef} type="file" accept="application/pdf,.pdf" aria-label="Choose a PDF résumé" className="lp-focus block w-full rounded-[3px] border border-[var(--lp-line-strong)] bg-[var(--lp-card)] p-1.5 text-[13px] file:mr-3 file:rounded-[2px] file:border-0 file:bg-[var(--lp-paper-2)] file:px-3 file:py-1.5 file:text-[13px] file:font-medium" />
                            <button type="button" className={btnOutline} disabled={upload.isPending} onClick={() => { const file = fileRef.current?.files?.[0]; if (!file) { toast({ title: "Choose a PDF first", variant: "destructive" }); return; } upload.mutate(file); }}>
                              {upload.isPending ? <Loader2 aria-hidden className="h-4 w-4 animate-spin" /> : <Upload aria-hidden className="h-4 w-4" />}Upload PDF
                            </button>
                          </div>
                        )}
                      </Block>
                      {c.source && <Block title="Source"><p className="text-[14px] capitalize text-[var(--lp-ink-2)]">{c.source.replace(/[_-]+/g, " ")}</p></Block>}
                      {c.lastInterviewAt && <Block title="Last interview"><p className="text-[14px] text-[var(--lp-ink-2)]">{format(new Date(c.lastInterviewAt), "d MMM yyyy")}</p></Block>}
                      {canErase && !c.anonymizedAt && <Block title="Privacy"><CandidateErase candidate={{ id: c.id, name: c.name }} onErased={onClose} /></Block>}
                    </aside>
                  </div>
                </TabsContent>

                <TabsContent value="application" className="mt-0"><CandidateApplication candidate={c} /></TabsContent>

                <TabsContent value="assessment" className="mt-0 max-w-[640px] space-y-4 px-6 py-6">
                  <p className="text-[14px] text-[var(--lp-muted)]">Results from the HiPeople assessment.</p>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div><label htmlFor="as-score" className={labelCls}>Score</label><Input id="as-score" inputMode="decimal" className={field} value={a.score} disabled={!canDecide} onChange={(e) => setA({ ...a, score: e.target.value })} /></div>
                    <div><label htmlFor="as-pct" className={labelCls}>Percentile (0 to 100)</label><Input id="as-pct" inputMode="decimal" className={field} value={a.percentile} disabled={!canDecide} onChange={(e) => setA({ ...a, percentile: e.target.value })} /></div>
                  </div>
                  <div><label htmlFor="as-link" className={labelCls}>Report link</label><Input id="as-link" className={field} placeholder="https://" value={a.link} disabled={!canDecide} onChange={(e) => setA({ ...a, link: e.target.value })} /></div>
                  {c.assessment?.completedAt && <p className="text-[13px] text-[var(--lp-muted)]">Completed {format(new Date(c.assessment.completedAt), "d MMM yyyy")}</p>}
                  {httpsOnly(c.assessment?.link) && <a className="lp-focus inline-block text-[14px] font-medium text-[var(--lp-green)] underline underline-offset-2" href={httpsOnly(c.assessment?.link)!} target="_blank" rel="noopener noreferrer">Open the assessment report</a>}
                  {canDecide
                    ? <div><button type="button" className={btnPrimary} onClick={() => saveAssessment.mutate()} disabled={saveAssessment.isPending}>{saveAssessment.isPending && <Loader2 aria-hidden className="h-4 w-4 animate-spin" />}Save assessment</button></div>
                    : <p className={hintCls}>Only directors and above can change assessment results.</p>}
                </TabsContent>

                <TabsContent value="ai" className="mt-0 max-w-[760px] space-y-5 px-6 py-6">
                  <div className="flex flex-wrap gap-2">
                    {canEdit && <button type="button" className={btnOutline} disabled={ai.isPending || !(c.hasResumeFile || ext)} onClick={() => ai.mutate("parse-resume")}>{ai.isPending && ai.variables === "parse-resume" && <Loader2 aria-hidden className="h-4 w-4 animate-spin" />}Read résumé with AI</button>}
                    {canEdit && <button type="button" className={btnOutline} disabled={ai.isPending || !c.job} onClick={() => ai.mutate("match")}>{ai.isPending && ai.variables === "match" && <Loader2 aria-hidden className="h-4 w-4 animate-spin" />}Score job match</button>}
                  </div>
                  <p className={hintCls}>AI steps use the OpenRouter key connected in Integrations. The résumé text is sent to that service.</p>
                  <Block title="Job match">
                    {c.matchScore == null ? <p className="text-[14px] text-[var(--lp-muted)]">Not scored yet.</p> : (
                      <div className="space-y-3">
                        <div className="flex items-center gap-4"><span className="lp-serif text-[44px] leading-none">{c.matchScore}%</span><div className="flex-1"><Match value={c.matchScore} wide /></div></div>
                        {match?.explanation && <p className="text-[14px] leading-relaxed text-[var(--lp-ink-2)]">{match.explanation}</p>}
                        {[["Strengths", match?.strengths], ["Weaknesses", match?.weaknesses], ["Suggestions", match?.recommendations]].map(([t, l]) => Array.isArray(l) && l.length > 0 && (
                          <div key={t as string}><h4 className="text-[13px] font-medium text-[var(--lp-muted)]">{t as string}</h4><ul className="mt-1 list-disc space-y-1 pl-5 text-[14px] text-[var(--lp-ink-2)]">{(l as string[]).map((x, i) => <li key={i}>{x}</li>)}</ul></div>
                        ))}
                      </div>
                    )}
                  </Block>
                  <Block title="What the AI read in the résumé">
                    {!parsed ? <p className="text-[14px] text-[var(--lp-muted)]">Nothing yet.</p> : (
                      <div className="space-y-3 text-[14px] text-[var(--lp-ink-2)]">
                        {parsed.summary && <p className="leading-relaxed">{parsed.summary}</p>}
                        {[["Name", parsed.name], ["Email", parsed.email], ["Phone", parsed.phone], ["Location", parsed.location], ["Experience", parsed.experienceYears != null ? `${parsed.experienceYears} years` : null]].filter(([, v]) => v).map(([k, v]) => <div key={k as string}><span className="text-[var(--lp-muted)]">{k}: </span>{String(v)}</div>)}
                        {Array.isArray(parsed.skills) && parsed.skills.length > 0 && <ul className="flex flex-wrap gap-1.5">{parsed.skills.map((s: string, i: number) => <li key={i} className="rounded-[3px] border border-[var(--lp-line-strong)] bg-[var(--lp-card)] px-2 py-1 text-[12px]">{s}</li>)}</ul>}
                        {Array.isArray(parsed.experience) && parsed.experience.length > 0 && <div><h4 className="text-[13px] font-medium text-[var(--lp-muted)]">Experience</h4>{parsed.experience.map((x: any, i: number) => <div key={i} className="mt-2"><b className="font-medium text-[var(--lp-ink)]">{x.position}</b> · {x.company}{x.duration ? ` (${x.duration})` : ""}{x.description && <div className="text-[var(--lp-muted)]">{x.description}</div>}</div>)}</div>}
                        {Array.isArray(parsed.education) && parsed.education.length > 0 && <div><h4 className="text-[13px] font-medium text-[var(--lp-muted)]">Education</h4>{parsed.education.map((x: any, i: number) => <div key={i} className="mt-2"><b className="font-medium text-[var(--lp-ink)]">{x.degree}</b>{x.field ? `, ${x.field}` : ""} · {x.institution}{x.year ? ` (${x.year})` : ""}</div>)}</div>}
                      </div>
                    )}
                  </Block>
                </TabsContent>

                {canEdit && <TabsContent value="emails" className="mt-0 px-6 py-6"><CandidateEmails candidateId={c.id} onResend={actionCandidate ? () => start("interview", actionCandidate) : undefined} /></TabsContent>}
                <TabsContent value="comments" className="mt-0 px-6 py-6"><CommentsSection entityType="candidate" entityId={c.id} /></TabsContent>
              </div>

              {!locked && (
                <div className={`${footerCls} items-center`}>
                  <p className="mr-auto text-[13px] text-[var(--lp-muted)]" aria-live="polite">{dirty ? "You have unsaved changes." : "All changes saved."}</p>
                  <button type="button" className={btnPrimary} onClick={() => save.mutate()} disabled={save.isPending || !dirty}>
                    {save.isPending && <Loader2 aria-hidden className="h-4 w-4 animate-spin" />}Save changes
                  </button>
                </div>
              )}
            </Tabs>
          )}
        </DialogContent>
      </Dialog>
      {host}
    </>
  );
}
