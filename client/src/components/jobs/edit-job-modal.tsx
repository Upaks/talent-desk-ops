import { useEffect, useId, useRef, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import ReactMarkdown from "react-markdown";
import { Loader2 } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { Job } from "@/types";
import FormPicker from "./form-picker";
import {
  btnPrimary, btnQuiet, Choice, dialogCls, dialogDescCls, dialogHeaderCls, dialogTitleCls, field, footerCls, hintCls, labelCls,
  ROLE_TYPES, URGENCY, useJobPermissions,
} from "./jobs-ui";

interface EditJobModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  job: Job;
  onSuccess?: () => void;
}

export default function EditJobModal({ open, onOpenChange, job, onSuccess }: EditJobModalProps) {
  const { toast } = useToast();
  const uid = useId();
  const { canPublish } = useJobPermissions(job);
  const [jobTitle, setJobTitle] = useState("");
  const [formTemplateId, setFormTemplateId] = useState("");
  const [roleType, setRoleType] = useState("Full-time");
  const [department, setDepartment] = useState("");
  const [urgency, setUrgency] = useState("Normal (Within a month)");
  const [skills, setSkills] = useState("");
  const [teamContext, setTeamContext] = useState("");
  const [description, setDescription] = useState("");
  const [expressReview, setExpressReview] = useState(false);
  const [status, setStatus] = useState("draft");
  const [preview, setPreview] = useState(false);
  const [titleError, setTitleError] = useState(false);
  const titleRef = useRef<HTMLInputElement>(null);

  // Start from the saved job every time the window opens
  useEffect(() => {
    if (open && job) {
      setJobTitle(job.title || "");
      setRoleType(job.employmentType || "Full-time");
      setDepartment(job.department || "");
      setUrgency(job.urgency || "Normal (Within a month)");
      setSkills((job.skills ?? []).join(", "));
      setTeamContext(job.teamContext || "");
      setDescription(job.description || "");
      setExpressReview(job.expressReview || false);
      setStatus(job.status || "draft");
      setFormTemplateId(job.formTemplateId || "");
      setPreview(false);
      setTitleError(false);
    }
    // only when it opens or a different job is shown; a background refresh must not wipe what is being typed
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, job.id]);

  const updateJobMutation = useMutation({
    mutationFn: async (jobData: any) => {
      const { status: wanted, ...fields } = jobData;
      let saved = await (await apiRequest("PATCH", `/api/jobs/${job.id}`, fields)).json();
      // publishing and closing are their own steps (director and above)
      try {
        if (wanted === "active" && job.status !== "active") saved = await (await apiRequest("POST", `/api/jobs/${job.id}/approve`, {})).json();
        else if (wanted === "closed" && job.status === "active") saved = await (await apiRequest("POST", `/api/jobs/${job.id}/close`, {})).json();
      } catch (e) {
        throw new Error(`Your edits were saved, but the status was not changed. ${(e as Error).message}`);
      }
      return saved;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/jobs"] });
      queryClient.invalidateQueries({ queryKey: [`/api/jobs/${job.id}`] });
      toast({ title: "Job updated", description: "The job has been successfully updated." });
      onOpenChange(false);
      onSuccess?.();
    },
    onError: (error: Error) => {
      // the edit itself may have been saved before the publish step was refused
      queryClient.invalidateQueries({ queryKey: ["/api/jobs"] });
      toast({ title: "Failed to update job", description: error.message, variant: "destructive" });
    },
  });
  const busy = updateJobMutation.isPending;

  const handleSubmit = () => {
    if (!jobTitle.trim()) {
      setTitleError(true);
      titleRef.current?.focus();
      return;
    }
    if (locked) {
      // on a live job only the non-public setting may be changed by this role
      updateJobMutation.mutate({ expressReview });
      return;
    }
    updateJobMutation.mutate({
      title: jobTitle,
      employmentType: roleType,
      department: department || null,
      urgency: urgency || null,
      skills: skills.split(/[,\n]/).map((x) => x.trim().slice(0, 100)).filter(Boolean).slice(0, 100),
      teamContext: teamContext || null,
      description: description || null,
      expressReview: expressReview,
      formTemplateId: formTemplateId || null,
      status: status,
    });
  };

  // the same options the server will accept for this person and this job
  const open_ = job.status === "draft" || job.status === "review";
  const statusOptions: { value: string; name: string; hint: string }[] = [];
  if (open_) statusOptions.push({ value: job.status, name: job.status === "draft" ? "Draft" : "In review", hint: "Not visible to applicants" });
  if (canPublish) statusOptions.push({ value: "active", name: "Active", hint: "Accepting applications" });
  if (canPublish && !open_) statusOptions.push({ value: "closed", name: "Closed", hint: "No new applications" });
  if (!canPublish && !open_) statusOptions.push({ value: job.status, name: job.status === "active" ? "Active" : "Closed", hint: job.status === "active" ? "Accepting applications" : "No new applications" });

  // a live job's public wording is director-and-above only (the server refuses the rest)
  const locked = job.status === "active" && !canPublish;
  const lockNote = "Only a director or above can change this on a live job.";

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!busy) onOpenChange(o); }}>
      <DialogContent className={`${dialogCls} sm:max-w-[760px]`}>
        <DialogHeader className={dialogHeaderCls}>
          <DialogTitle className={dialogTitleCls}>Edit job</DialogTitle>
          <DialogDescription className={dialogDescCls}>
            Changes are saved to the job as soon as you press Save.{locked ? " This job is live, so some wording is locked for your role." : ""}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={(e) => { e.preventDefault(); if (!busy) handleSubmit(); }} className="flex min-h-0 flex-1 flex-col">
          <div className="min-h-0 flex-1 space-y-6 overflow-y-auto px-6 py-6">
            <div className="grid gap-5 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label htmlFor={`${uid}-title`} className={labelCls}>Job title</label>
                <Input
                  id={`${uid}-title`} ref={titleRef}
                  className={`${field} ${titleError ? "border-[var(--lp-signal)]" : ""}`}
                  value={jobTitle} disabled={busy || locked}
                  aria-invalid={titleError} aria-describedby={titleError ? `${uid}-title-err` : locked ? `${uid}-lock` : undefined}
                  placeholder="e.g. Senior full stack developer"
                  onChange={(e) => { setJobTitle(e.target.value); if (titleError) setTitleError(false); }}
                />
                {titleError && <p id={`${uid}-title-err`} role="alert" className="mt-1.5 text-[13px] text-[var(--lp-signal)]">Enter a job title to continue.</p>}
                {locked && <p id={`${uid}-lock`} className={hintCls}>{lockNote}</p>}
              </div>
              <div>
                <label htmlFor={`${uid}-dept`} className={labelCls}>Department</label>
                <Input id={`${uid}-dept`} className={field} value={department} disabled={busy || locked} placeholder="e.g. Engineering, Sales" onChange={(e) => setDepartment(e.target.value)} />
              </div>
              <div className="[&_label]:mb-1.5 [&_label]:block [&_label]:text-[13px] [&_label]:font-medium [&_label]:text-[var(--lp-ink-2)] [&_button]:h-11 [&_button]:rounded-[3px] [&_button]:border-[var(--lp-line-strong)] [&_button]:bg-[var(--lp-card)] [&_button]:text-[15px] [&_p]:text-[12px] [&_p]:text-[var(--lp-muted)]">
                <FormPicker id={`${uid}-form`} value={formTemplateId} onChange={setFormTemplateId} disabled={busy || locked} />
              </div>
            </div>

            <Choice legend="Status" name={`${uid}-status`} value={status} onChange={setStatus} disabled={busy} cols="grid-cols-2 sm:grid-cols-3" options={statusOptions} />
            {!canPublish && <p className={`${hintCls} -mt-4`}>A director or above publishes and closes jobs.</p>}

            <Choice legend="Role type" name={`${uid}-type`} value={roleType} onChange={setRoleType} disabled={busy || locked} cols="grid-cols-2 sm:grid-cols-4" options={ROLE_TYPES.map((t) => ({ value: t, name: t }))} />
            <Choice legend="Hiring urgency" name={`${uid}-urgency`} value={urgency} onChange={setUrgency} disabled={busy || locked} cols="grid-cols-2 sm:grid-cols-4" options={URGENCY} />

            <div>
              <label htmlFor={`${uid}-skills`} className={labelCls}>Skills and what success looks like</label>
              <Textarea id={`${uid}-skills`} className={`${field} h-auto min-h-[84px] py-2.5 leading-relaxed`} rows={3} value={skills} disabled={busy || locked} onChange={(e) => setSkills(e.target.value)} placeholder="React, TypeScript, ships features end to end" />
              <p className={hintCls}>Separate items with commas or new lines.</p>
            </div>

            <div>
              <label htmlFor={`${uid}-team`} className={labelCls}>About the team <span className="font-normal text-[var(--lp-muted)]">(optional)</span></label>
              <Textarea id={`${uid}-team`} className={`${field} h-auto min-h-[72px] py-2.5 leading-relaxed`} rows={2} value={teamContext} disabled={busy || locked} onChange={(e) => setTeamContext(e.target.value)} placeholder="A short note on who this person will work with" />
            </div>

            <div>
              <div className="mb-1.5 flex items-end justify-between gap-3">
                <label htmlFor={`${uid}-desc`} className="text-[13px] font-medium text-[var(--lp-ink-2)]">Job description</label>
                <div role="group" aria-label="Description view" className="flex rounded-[3px] border border-[var(--lp-line-strong)] bg-[var(--lp-card)] p-0.5 text-[12px]">
                  {[{ v: false, l: "Write" }, { v: true, l: "Preview" }].map((o) => (
                    <button key={o.l} type="button" aria-pressed={preview === o.v} onClick={() => setPreview(o.v)}
                      className={`lp-focus rounded-[2px] px-2.5 py-1 transition-colors ${preview === o.v ? "bg-[var(--lp-ink)] text-[var(--lp-paper)]" : "text-[var(--lp-muted)] hover:text-[var(--lp-ink)]"}`}>{o.l}</button>
                  ))}
                </div>
              </div>
              {preview ? (
                <div className="min-h-[220px] max-h-[360px] overflow-y-auto rounded-[3px] border border-[var(--lp-line-strong)] bg-[var(--lp-card)] px-4 py-3 text-[14px] leading-relaxed text-[var(--lp-ink-2)] [&_h1]:lp-serif [&_h1]:mt-4 [&_h1]:text-[24px] [&_h2]:mt-4 [&_h2]:text-[16px] [&_h2]:font-semibold [&_li]:ml-5 [&_li]:list-disc [&_p]:my-2">
                  {description.trim() ? <ReactMarkdown>{description}</ReactMarkdown> : <p className="text-[var(--lp-muted)]">Nothing to preview yet.</p>}
                </div>
              ) : (
                <Textarea id={`${uid}-desc`} className={`${field} h-auto min-h-[220px] py-2.5 leading-relaxed`} rows={9} value={description} disabled={busy || locked} onChange={(e) => setDescription(e.target.value)} placeholder="Full job description. Markdown is supported: # headings, - bullet points, **bold**." />
              )}
              {locked ? <p className={hintCls}>{lockNote}</p> : <p className={hintCls}>Markdown is supported: # for headings, - for bullet points, **bold**.</p>}
            </div>

            <div className="flex items-start gap-4 rounded-[3px] border border-[var(--lp-line)] bg-[var(--lp-card)] p-4">
              <div className="min-w-0 flex-1">
                <label htmlFor={`${uid}-express`} className="block text-[14px] font-medium text-[var(--lp-ink)]">Express review</label>
                <p className={`${hintCls} !mt-1`}>Send the assessment to candidates straight away, instead of waiting the usual 3 hours.</p>
              </div>
              <Switch id={`${uid}-express`} checked={expressReview} onCheckedChange={setExpressReview} disabled={busy} className="mt-0.5 data-[state=checked]:bg-[var(--lp-green)]" />
            </div>
          </div>

          <div className={footerCls}>
            <button type="button" className={btnQuiet} onClick={() => onOpenChange(false)} disabled={busy}>Cancel</button>
            <button type="submit" className={btnPrimary} disabled={busy}>
              {busy ? (<><Loader2 aria-hidden className="h-4 w-4 animate-spin" />Saving…</>) : "Save changes"}
            </button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
