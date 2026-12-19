import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { useId, useRef, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { Loader2 } from "lucide-react";
import JobPreviewModal from "./job-preview-modal";
import FormPicker from "./form-picker";
import { Choice, ROLE_TYPES, URGENCY, field, hintCls, labelCls } from "./jobs-ui";

interface HiringIntakeFormProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export default function HiringIntakeForm({ open, onOpenChange }: HiringIntakeFormProps) {
  const { toast } = useToast();
  const uid = useId();
  const [jobTitle, setJobTitle] = useState("");
  const [roleType, setRoleType] = useState("Full-time");
  const [formTemplateId, setFormTemplateId] = useState("");
  const [urgency, setUrgency] = useState("Normal (Within a month)");
  const [skills, setSkills] = useState("");
  const [teamContext, setTeamContext] = useState("");
  const [expressReview, setExpressReview] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [generatedJob, setGeneratedJob] = useState<any>(null);
  const [titleError, setTitleError] = useState(false);
  const titleRef = useRef<HTMLInputElement>(null);

  const generateJobMutation = useMutation({
    mutationFn: async (jobData: any) => {
      const res = await apiRequest("POST", "/api/jobs", jobData);
      return await res.json();
    },
    onSuccess: (data) => {
      // Show preview modal with generated job description
      setGeneratedJob(data);
      setPreviewOpen(true);

      // Invalidate jobs query to refresh jobs list
      queryClient.invalidateQueries({ queryKey: ['/api/jobs'] });

      toast({
        title: "Job description generated",
        description: "Please review and approve the generated job description.",
      });
    },
    onError: (error: Error) => {
      toast({
        title: "Failed to generate job description",
        description: error.message,
        variant: "destructive",
      });
    },
  });
  const busy = generateJobMutation.isPending;

  const handleSubmit = () => {
    if (!jobTitle.trim()) {
      setTitleError(true);
      titleRef.current?.focus();
      return;
    }

    generateJobMutation.mutate({
      title: jobTitle.trim(),
      employmentType: roleType,
      urgency,
      skills: skills.split(/[,\n]/).map((s) => s.trim().slice(0, 100)).filter(Boolean).slice(0, 100),
      teamContext: teamContext.trim() || null,
      expressReview,
      ...(formTemplateId ? { formTemplateId } : {}),
      generateDescription: true, // the server drafts the description
      status: "draft",
    });
  };

  const handleClosePreview = () => {
    setPreviewOpen(false);
    onOpenChange(false);
    // the request is saved; start the next one from a clean form
    setJobTitle(""); setRoleType("Full-time"); setFormTemplateId(""); setUrgency("Normal (Within a month)");
    setSkills(""); setTeamContext(""); setExpressReview(false); setTitleError(false);
  };

  return (
    <>
      <Dialog open={open} onOpenChange={(o) => { if (!busy) onOpenChange(o); }}>
        <DialogContent className="lp-root flex max-h-[92vh] w-[calc(100vw-1.5rem)] flex-col gap-0 overflow-hidden rounded-[6px] border-[var(--lp-line-strong)] bg-[var(--lp-paper)] p-0 text-[var(--lp-ink)] shadow-[0_24px_60px_rgba(22,20,15,0.28)] sm:max-w-[680px] sm:rounded-[6px]">
          <DialogHeader className="space-y-2 border-b border-[var(--lp-line)] px-6 pb-5 pr-14 pt-6">
            <DialogTitle className="lp-serif text-[34px] font-normal leading-none tracking-normal">New hiring request</DialogTitle>
            <DialogDescription className="max-w-[52ch] text-[14px] leading-relaxed text-[var(--lp-muted)]">
              Tell us about the role. We draft the job description for you, and you review it before anything is published.
            </DialogDescription>
          </DialogHeader>

          <form
            onSubmit={(e) => { e.preventDefault(); if (!busy) handleSubmit(); }}
            className="flex min-h-0 flex-1 flex-col"
          >
            <div className="min-h-0 flex-1 space-y-6 overflow-y-auto px-6 py-6">
              <div>
                <label htmlFor={`${uid}-title`} className={labelCls}>Job title</label>
                <Input
                  id={`${uid}-title`}
                  ref={titleRef}
                  className={`${field} ${titleError ? "border-[var(--lp-signal)]" : ""}`}
                  placeholder="e.g. Senior full stack developer"
                  value={jobTitle}
                  disabled={busy}
                  aria-invalid={titleError}
                  aria-describedby={titleError ? `${uid}-title-err` : undefined}
                  autoFocus
                  onChange={(e) => { setJobTitle(e.target.value); if (titleError) setTitleError(false); }}
                />
                {titleError && <p id={`${uid}-title-err`} role="alert" className="mt-1.5 text-[13px] text-[var(--lp-signal)]">Enter a job title to continue.</p>}
              </div>

              <Choice legend="Role type" name={`${uid}-type`} value={roleType} onChange={setRoleType} disabled={busy} cols="grid-cols-2 sm:grid-cols-4" options={ROLE_TYPES.map((t) => ({ value: t, name: t }))} />

              <Choice legend="How soon do you need this person?" name={`${uid}-urgency`} value={urgency} onChange={setUrgency} disabled={busy} cols="grid-cols-2 sm:grid-cols-4" options={URGENCY} />

              <div className="[&_label]:mb-1.5 [&_label]:block [&_label]:text-[13px] [&_label]:font-medium [&_label]:text-[var(--lp-ink-2)] [&_button]:h-11 [&_button]:rounded-[3px] [&_button]:border-[var(--lp-line-strong)] [&_button]:bg-[var(--lp-card)] [&_button]:text-[15px] [&_p]:text-[12px] [&_p]:text-[var(--lp-muted)]">
                <FormPicker id={`${uid}-form`} value={formTemplateId} onChange={setFormTemplateId} />
              </div>

              <div>
                <label htmlFor={`${uid}-skills`} className={labelCls}>Skills and what success looks like</label>
                <Textarea
                  id={`${uid}-skills`}
                  className={`${field} h-auto min-h-[92px] py-2.5 leading-relaxed`}
                  placeholder="React, TypeScript, five years of experience, ships features end to end"
                  rows={3}
                  value={skills}
                  disabled={busy}
                  onChange={(e) => setSkills(e.target.value)}
                />
                <p className={hintCls}>Separate items with commas or new lines. They shape the job description we draft.</p>
              </div>

              <div>
                <label htmlFor={`${uid}-team`} className={labelCls}>About the team <span className="font-normal text-[var(--lp-muted)]">(optional)</span></label>
                <Textarea
                  id={`${uid}-team`}
                  className={`${field} h-auto min-h-[72px] py-2.5 leading-relaxed`}
                  placeholder="A short note on who this person will work with"
                  rows={2}
                  value={teamContext}
                  disabled={busy}
                  onChange={(e) => setTeamContext(e.target.value)}
                />
              </div>

              <div className="flex items-start gap-4 rounded-[3px] border border-[var(--lp-line)] bg-[var(--lp-card)] p-4">
                <div className="min-w-0 flex-1">
                  <label htmlFor={`${uid}-express`} className="block text-[14px] font-medium text-[var(--lp-ink)]">Express review</label>
                  <p className={`${hintCls} !mt-1`}>Send the assessment to candidates straight away, instead of waiting the usual 3 hours.</p>
                </div>
                <Switch id={`${uid}-express`} checked={expressReview} onCheckedChange={setExpressReview} disabled={busy} className="mt-0.5 data-[state=checked]:bg-[var(--lp-green)]" />
              </div>
            </div>

            <div className="flex flex-col-reverse gap-2 border-t border-[var(--lp-line)] bg-[var(--lp-paper-2)] px-6 py-4 sm:flex-row sm:items-center sm:justify-end">
              <button
                type="button"
                onClick={() => onOpenChange(false)}
                disabled={busy}
                className="lp-focus h-11 rounded-[3px] px-5 text-[14px] font-medium text-[var(--lp-ink-2)] transition-colors hover:bg-[rgba(22,20,15,0.06)] disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy}
                className="lp-focus inline-flex h-11 items-center justify-center gap-2 rounded-[3px] bg-[var(--lp-green)] px-5 text-[14px] font-medium text-[var(--lp-paper)] transition-colors hover:bg-[#173d2f] disabled:bg-[rgba(30,77,59,0.5)]"
              >
                {busy ? (<><Loader2 aria-hidden className="h-4 w-4 animate-spin" />Writing the job description…</>) : "Draft job description"}
              </button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {generatedJob && (
        <JobPreviewModal
          open={previewOpen}
          onOpenChange={setPreviewOpen}
          job={generatedJob}
          onClose={handleClosePreview}
        />
      )}
    </>
  );
}
