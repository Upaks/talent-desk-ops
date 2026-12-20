import { useRef, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Loader2, Plus, Upload, X } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { queryClient, apiJson, apiRequest } from "@/lib/queryClient";
import { useAuth } from "@/hooks/use-auth";
import { useToast } from "@/hooks/use-toast";
import { canDecideCandidates } from "@/lib/candidate-status";
import type { Job } from "@/types";
import { btnOutline, btnPrimary, btnQuiet, dialogCls, dialogDescCls, dialogHeaderCls, dialogTitleCls, field, footerCls, hintCls, labelCls, statusLabel } from "@/components/jobs/jobs-ui";
import "./candidate-ui";

const MAX_SKILLS = 3;
const MAX_RESUME = 5 * 1024 * 1024;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const errCls = "mt-1.5 text-[13px] text-[var(--lp-signal)]";

type Form = { jobId: string; name: string; email: string; phone: string; location: string; source: string; experience: string; salary: string; score: string; percentile: string };
const EMPTY: Form = { jobId: "", name: "", email: "", phone: "", location: "", source: "", experience: "", salary: "", score: "", percentile: "" };

/** A PDF starts with "%PDF-". The server checks again; this just saves a round trip for the obvious mistakes. */
async function resumeProblem(file: File): Promise<string | null> {
  if (!/\.pdf$/i.test(file.name) && file.type !== "application/pdf") return "Only PDF files are allowed.";
  if (file.size > MAX_RESUME) return "The résumé must be smaller than 5 MB.";
  const head = new TextDecoder().decode(await file.slice(0, 5).arrayBuffer());
  return head === "%PDF-" ? null : "This file does not look like a PDF.";
}

const whole = (s: string, min: number, max: number) => { const t = s.trim(); if (!t) return null; const n = Number(t); return Number.isInteger(n) && n >= min && n <= max ? n : NaN; };

interface AddCandidateFormProps { open: boolean; onOpenChange: (open: boolean) => void }

export default function AddCandidateForm({ open, onOpenChange }: AddCandidateFormProps) {
  const { toast } = useToast();
  const { user } = useAuth();
  const canDecide = canDecideCandidates(user?.role);
  const [f, setF] = useState<Form>(EMPTY);
  const [skills, setSkills] = useState<string[]>([]);
  const [skillInput, setSkillInput] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const fileRef = useRef<HTMLInputElement>(null);
  const set = (k: keyof Form) => (e: { target: { value: string } }) => { setF((p) => ({ ...p, [k]: e.target.value })); if (errors[k]) setErrors((p) => ({ ...p, [k]: "" })); };

  const { data: jobs, isLoading: loadingJobs } = useQuery<Job[]>({ queryKey: ["/api/jobs"], enabled: open });
  const jobList = Array.isArray(jobs) ? jobs : [];

  const reset = () => { setF(EMPTY); setSkills([]); setSkillInput(""); setFile(null); setErrors({}); if (fileRef.current) fileRef.current.value = ""; };

  const add = useMutation({
    mutationFn: async () => {
      const exp = whole(f.experience, 0, 80);
      const payload = {
        jobId: f.jobId, name: f.name.trim(), email: f.email.trim(),
        phone: f.phone.trim() || null, location: f.location.trim() || null, source: f.source.trim() || "manual",
        experienceYears: exp === null ? null : exp,
        ...(canDecide ? { expectedSalary: f.salary.trim() || null } : {}),
        skills,
      };
      const created = await apiJson<{ id: string }>("POST", "/api/candidates", payload);
      // the candidate exists now; the extras below can fail without losing it
      const problems: string[] = [];
      const score = whole(f.score, 0, 100), pct = whole(f.percentile, 0, 100);
      if (canDecide && (score !== null || pct !== null)) {
        try { await apiJson("PUT", `/api/candidates/${created.id}/assessment`, { score, percentile: pct }); }
        catch (e) { problems.push(`assessment: ${e instanceof Error ? e.message : "not saved"}`); }
      }
      if (file) {
        try { const body = new FormData(); body.append("resume", file); await apiRequest("POST", `/api/candidates/${created.id}/resume`, body); }
        catch (e) { problems.push(`résumé: ${e instanceof Error ? e.message : "not uploaded"}`); }
      }
      return { created, problems };
    },
    onSuccess: ({ problems }) => {
      queryClient.invalidateQueries({ predicate: (q) => typeof q.queryKey[0] === "string" && (q.queryKey[0] as string).startsWith("/api/candidates") });
      if (problems.length) toast({ title: "Candidate added, but not everything was saved", description: problems.join("; "), variant: "destructive" });
      else toast({ title: "Candidate added", description: `${f.name.trim()} is now in the list.` });
      reset(); onOpenChange(false);
    },
    onError: (e: Error) => toast({ title: "The candidate was not added", description: e.message || "Please try again.", variant: "destructive" }),
  });

  const submit = (ev: React.FormEvent) => {
    ev.preventDefault();
    if (add.isPending) return;
    const next: Record<string, string> = {};
    if (!f.jobId) next.jobId = "Choose the role they applied for.";
    if (f.name.trim().length < 2) next.name = "Enter their full name.";
    if (!EMAIL.test(f.email.trim())) next.email = "Enter a valid email address.";
    if (Number.isNaN(whole(f.experience, 0, 80))) next.experience = "Use a whole number of years, 0 to 80.";
    if (canDecide) {
      if (Number.isNaN(whole(f.score, 0, 100))) next.score = "Use a whole number from 0 to 100.";
      if (Number.isNaN(whole(f.percentile, 0, 100))) next.percentile = "Use a whole number from 0 to 100.";
    }
    setErrors(next);
    if (Object.values(next).some(Boolean)) {
      const first = ["jobId", "name", "email", "experience", "score", "percentile"].find((k) => next[k]);
      if (first) document.getElementById(`ac-${first}`)?.focus();
      return;
    }
    add.mutate();
  };

  const addSkill = () => {
    const s = skillInput.trim().slice(0, 100);
    if (s && skills.length < MAX_SKILLS && !skills.some((x) => x.toLowerCase() === s.toLowerCase())) setSkills([...skills, s]);
    setSkillInput("");
  };

  const pickFile = async (picked: File | undefined) => {
    if (!picked) return; // the picker was cancelled: keep what was chosen before
    const problem = await resumeProblem(picked);
    if (problem) { setErrors((p) => ({ ...p, resume: problem })); setFile(null); if (fileRef.current) fileRef.current.value = ""; return; }
    setErrors((p) => ({ ...p, resume: "" })); setFile(picked);
  };

  const busy = add.isPending;
  const close = (o: boolean) => { if (busy) return; if (!o) reset(); onOpenChange(o); };

  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent className={`${dialogCls} sm:max-w-[680px]`}>
        <DialogHeader className={dialogHeaderCls}>
          <DialogTitle className={dialogTitleCls}>Add a candidate</DialogTitle>
          <DialogDescription className={dialogDescCls}>For someone who did not apply through the form: a referral, a sourced profile, or a walk-in.</DialogDescription>
        </DialogHeader>

        <form onSubmit={submit} noValidate className="flex min-h-0 flex-1 flex-col">
          <div className="min-h-0 flex-1 space-y-7 overflow-y-auto px-6 py-6">
            <section aria-labelledby="ac-h-role" className="space-y-4">
              <h3 id="ac-h-role" className="text-[13px] font-medium text-[var(--lp-muted)]">Role</h3>
              <div>
                <label htmlFor="ac-jobId" className={labelCls}>Applying for <span aria-hidden className="text-[var(--lp-signal)]">*</span></label>
                <select id="ac-jobId" aria-required="true" value={f.jobId} onChange={set("jobId")} disabled={loadingJobs} aria-invalid={!!errors.jobId} aria-describedby={errors.jobId ? "ac-jobId-e" : undefined} className={`${field} lp-focus`}>
                  <option value="">{loadingJobs ? "Loading roles…" : jobList.length ? "Choose a role" : "No roles yet"}</option>
                  {jobList.map((j) => <option key={j.id} value={j.id}>{j.title}{j.status !== "active" ? ` (${statusLabel(j.status)})` : ""}</option>)}
                </select>
                {errors.jobId && <p id="ac-jobId-e" role="alert" className={errCls}>{errors.jobId}</p>}
              </div>
            </section>

            <section aria-labelledby="ac-h-who" className="space-y-4">
              <h3 id="ac-h-who" className="text-[13px] font-medium text-[var(--lp-muted)]">Who they are</h3>
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="ac-name" className={labelCls}>Full name <span aria-hidden className="text-[var(--lp-signal)]">*</span></label>
                  <Input id="ac-name" aria-required="true" className={field} value={f.name} onChange={set("name")} maxLength={300} autoComplete="off" aria-invalid={!!errors.name} aria-describedby={errors.name ? "ac-name-e" : undefined} />
                  {errors.name && <p id="ac-name-e" role="alert" className={errCls}>{errors.name}</p>}
                </div>
                <div>
                  <label htmlFor="ac-email" className={labelCls}>Email <span aria-hidden className="text-[var(--lp-signal)]">*</span></label>
                  <Input id="ac-email" aria-required="true" type="email" className={field} value={f.email} onChange={set("email")} maxLength={320} autoComplete="off" aria-invalid={!!errors.email} aria-describedby={errors.email ? "ac-email-e" : undefined} />
                  {errors.email && <p id="ac-email-e" role="alert" className={errCls}>{errors.email}</p>}
                </div>
                <div>
                  <label htmlFor="ac-phone" className={labelCls}>Phone</label>
                  <Input id="ac-phone" type="tel" className={field} value={f.phone} onChange={set("phone")} maxLength={50} autoComplete="off" />
                </div>
                <div>
                  <label htmlFor="ac-location" className={labelCls}>Location</label>
                  <Input id="ac-location" className={field} value={f.location} onChange={set("location")} maxLength={300} autoComplete="off" />
                </div>
              </div>
            </section>

            <section aria-labelledby="ac-h-bg" className="space-y-4">
              <h3 id="ac-h-bg" className="text-[13px] font-medium text-[var(--lp-muted)]">Background</h3>
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="ac-source" className={labelCls}>Where did you find them?</label>
                  <Input id="ac-source" className={field} value={f.source} onChange={set("source")} maxLength={100} placeholder="Referral, LinkedIn, Indeed…" autoComplete="off" />
                  <p className={hintCls}>Leave empty to record “manual”.</p>
                </div>
                <div>
                  <label htmlFor="ac-experience" className={labelCls}>Years of experience</label>
                  <Input id="ac-experience" inputMode="numeric" className={field} value={f.experience} onChange={set("experience")} aria-invalid={!!errors.experience} aria-describedby={errors.experience ? "ac-experience-e" : undefined} />
                  {errors.experience && <p id="ac-experience-e" role="alert" className={errCls}>{errors.experience}</p>}
                </div>
              </div>
              <div>
                <span id="ac-skills-l" className={labelCls}>Top skills <span className="font-normal text-[var(--lp-muted)]">(up to {MAX_SKILLS})</span></span>
                {skills.length > 0 && (
                  <ul aria-labelledby="ac-skills-l" className="mb-2 flex flex-wrap gap-1.5">
                    {skills.map((s) => (
                      <li key={s} className="inline-flex items-center gap-1 rounded-[3px] border border-[var(--lp-line-strong)] bg-[var(--lp-card)] py-1 pl-2 pr-1 text-[13px] text-[var(--lp-ink-2)]">
                        {s}<button type="button" aria-label={`Remove ${s}`} onClick={() => { setSkills(skills.filter((x) => x !== s)); document.getElementById("ac-skill-input")?.focus(); }} className="lp-focus rounded-[2px] p-0.5 text-[var(--lp-muted)] hover:text-[var(--lp-ink)]"><X aria-hidden className="h-3.5 w-3.5" /></button>
                      </li>
                    ))}
                  </ul>
                )}
                <div className="flex gap-2">
                  <Input id="ac-skill-input" aria-labelledby="ac-skills-l" className={field} value={skillInput} disabled={skills.length >= MAX_SKILLS} placeholder={skills.length >= MAX_SKILLS ? "Maximum reached" : "Type a skill and press Enter"}
                    onChange={(e) => setSkillInput(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addSkill(); } }} />
                  <button type="button" className={btnOutline + " !h-11 shrink-0"} onClick={addSkill} disabled={skills.length >= MAX_SKILLS || !skillInput.trim()}><Plus aria-hidden className="h-4 w-4" />Add</button>
                </div>
              </div>
            </section>

            {canDecide && (
              <section aria-labelledby="ac-h-as" className="space-y-4">
                <h3 id="ac-h-as" className="text-[13px] font-medium text-[var(--lp-muted)]">Pay and assessment</h3>
                <div className="grid gap-4 sm:grid-cols-3">
                  <div>
                    <label htmlFor="ac-salary" className={labelCls}>Expected salary</label>
                    <Input id="ac-salary" className={field} value={f.salary} onChange={set("salary")} maxLength={100} autoComplete="off" />
                  </div>
                  <div>
                    <label htmlFor="ac-score" className={labelCls}>HiPeople score</label>
                    <Input id="ac-score" inputMode="numeric" className={field} value={f.score} onChange={set("score")} aria-invalid={!!errors.score} aria-describedby={errors.score ? "ac-score-e" : undefined} />
                    {errors.score && <p id="ac-score-e" role="alert" className={errCls}>{errors.score}</p>}
                  </div>
                  <div>
                    <label htmlFor="ac-percentile" className={labelCls}>Percentile</label>
                    <Input id="ac-percentile" inputMode="numeric" className={field} value={f.percentile} onChange={set("percentile")} aria-invalid={!!errors.percentile} aria-describedby={errors.percentile ? "ac-percentile-e" : undefined} />
                    {errors.percentile && <p id="ac-percentile-e" role="alert" className={errCls}>{errors.percentile}</p>}
                  </div>
                </div>
                <p className={hintCls}>Only directors and above can see or enter these.</p>
              </section>
            )}

            <section aria-labelledby="ac-h-cv" className="space-y-3">
              <h3 id="ac-h-cv" className="text-[13px] font-medium text-[var(--lp-muted)]">Résumé</h3>
              <div className="relative flex flex-wrap items-center gap-3">
                <input ref={fileRef} id="ac-resume" type="file" accept="application/pdf,.pdf" className="peer sr-only" onChange={(e) => void pickFile(e.target.files?.[0])} aria-describedby="ac-resume-h" />
                <label htmlFor="ac-resume" className={`${btnOutline} cursor-pointer peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-[var(--lp-green)]`}><Upload aria-hidden className="h-4 w-4" />{file ? "Choose a different PDF" : "Choose a PDF"}</label>
                {file && (
                  <span className="inline-flex items-center gap-1.5 text-[14px] text-[var(--lp-ink-2)]">
                    {file.name}
                    <button type="button" aria-label="Remove the résumé" onClick={() => { setFile(null); setErrors((p) => ({ ...p, resume: "" })); if (fileRef.current) fileRef.current.value = ""; }} className="lp-focus rounded-[2px] p-0.5 text-[var(--lp-muted)] hover:text-[var(--lp-ink)]"><X aria-hidden className="h-4 w-4" /></button>
                  </span>
                )}
              </div>
              <p id="ac-resume-h" className={hintCls}>PDF only, up to 5 MB. It is uploaded after the candidate is saved.</p>
              {errors.resume && <p role="alert" className={errCls}>{errors.resume}</p>}
            </section>
          </div>

          <div className={footerCls}>
            <button type="button" className={btnQuiet} onClick={() => close(false)} disabled={busy}>Cancel</button>
            <button type="submit" className={btnPrimary} disabled={busy}>
              {busy ? (<><Loader2 aria-hidden className="h-4 w-4 animate-spin" />Adding…</>) : "Add candidate"}
            </button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
