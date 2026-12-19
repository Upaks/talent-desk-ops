import { useState } from "react";
import { Link } from "wouter";
import { Check, Copy, ExternalLink } from "lucide-react";
import { format, parseISO } from "date-fns";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useToast } from "@/hooks/use-toast";
import { dialogCls, dialogHeaderCls, dialogTitleCls, dialogDescCls, btnOutline, StatusPill } from "@/components/jobs/jobs-ui";
import type { FormTemplate } from "./form-types";

interface UsedJob { id: string; title: string; status: string }

/** Applicants never get a link to the form itself: they get the application link of a job that uses it. */
export default function ShareDialog({ open, onOpenChange, form, jobs }: { open: boolean; onOpenChange: (o: boolean) => void; form: Pick<FormTemplate, "id" | "name" | "isDefault" | "settings">; jobs: UsedJob[] }) {
  const { toast } = useToast();
  const [copied, setCopied] = useState<string | null>(null);
  const link = (id: string) => `${window.location.origin}/apply/${id}`;
  const copy = async (id: string) => {
    try { await navigator.clipboard.writeText(link(id)); setCopied(id); toast({ title: "Link copied", description: "The application link is on your clipboard." }); setTimeout(() => setCopied((c) => (c === id ? null : c)), 2000); }
    catch { toast({ title: "Could not copy", description: "Select the link and copy it by hand.", variant: "destructive" }); }
  };
  const live = jobs.filter((j) => j.status === "active");
  const s = form.settings ?? {};
  const closes = (() => { try { return s.expiryDate ? format(parseISO(s.expiryDate), "d MMM yyyy") : null; } catch { return null; } })();
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className={`${dialogCls} sm:max-w-[620px]`}>
        <DialogHeader className={dialogHeaderCls}>
          <DialogTitle className={dialogTitleCls}>Share this form</DialogTitle>
          <DialogDescription className={dialogDescCls}>Applicants reach a form through the application link of a job that uses it. Share the link of the job you are hiring for.</DialogDescription>
        </DialogHeader>
        <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-6 py-5">
          {jobs.length === 0 ? (
            <div className="rounded-[3px] border border-dashed border-[var(--lp-line-strong)] p-5 text-[14px] leading-relaxed text-[var(--lp-ink-2)]">
              <p className="font-medium text-[var(--lp-ink)]">No job uses this form yet.</p>
              <p className="mt-1">Pick it under “Application form” when you create or edit a job{form.isDefault ? "" : ", or make it the default form so every job without a chosen form uses it"}.</p>
              <Link href="/jobs" className="lp-focus lp-link mt-3 inline-block font-medium text-[var(--lp-green)]" onClick={() => onOpenChange(false)}>Go to job postings</Link>
            </div>
          ) : (
            <section aria-label="Jobs using this form">
              <h3 className="mb-2 text-[13px] font-medium text-[var(--lp-muted)]">Jobs using this form{form.isDefault && " (it is the default form)"}</h3>
              <ul className="divide-y divide-[var(--lp-line)] rounded-[3px] border border-[var(--lp-line)] bg-[var(--lp-card)]">
                {jobs.map((j) => (
                  <li key={j.id} className="p-3.5">
                    <div className="flex items-center justify-between gap-3">
                      <span className="min-w-0 truncate text-[14px] font-medium">{j.title}</span>
                      <StatusPill status={j.status} />
                    </div>
                    {j.status === "active" ? (
                      <div className="mt-2.5 flex items-center gap-2">
                        <input readOnly aria-label={`Application link for ${j.title}`} value={link(j.id)} onClick={(e) => e.currentTarget.select()}
                          className="lp-mono h-9 min-w-0 flex-1 rounded-[3px] border border-[var(--lp-line)] bg-[var(--lp-paper)] px-2.5 text-[12px] text-[var(--lp-ink-2)]" />
                        <button type="button" onClick={() => copy(j.id)} className={btnOutline}>{copied === j.id ? <><Check aria-hidden className="h-4 w-4" />Copied</> : <><Copy aria-hidden className="h-4 w-4" />Copy</>}</button>
                        <a href={link(j.id)} target="_blank" rel="noopener noreferrer" aria-label={`Open the application page for ${j.title} in a new tab`} className={`${btnOutline} px-2.5`}><ExternalLink aria-hidden className="h-4 w-4" /></a>
                      </div>
                    ) : (
                      <p className="mt-1.5 text-[13px] text-[var(--lp-muted)]">{j.status === "closed" ? "This job is closed, so its link no longer takes applications." : "The link starts working when the job is published."}</p>
                    )}
                  </li>
                ))}
              </ul>
              {live.length === 0 && <p className="mt-2 text-[13px] text-[var(--lp-muted)]">None of these jobs is taking applications right now.</p>}
            </section>
          )}
          {(closes || s.submissionLimit) && (
            <p className="rounded-[3px] bg-[var(--lp-green-soft)] px-3.5 py-2.5 text-[13px] leading-relaxed text-[var(--lp-ink-2)]">
              This form stops taking applications{closes ? ` from ${closes}` : ""}{closes && s.submissionLimit ? " or" : ""}{s.submissionLimit ? ` once a job has ${s.submissionLimit} ${s.submissionLimit === 1 ? "application" : "applications"}` : ""}.
            </p>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
