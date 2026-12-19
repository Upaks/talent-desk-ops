import { useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import ReactMarkdown from "react-markdown";
import { format } from "date-fns";
import { CheckCircle, Copy, ExternalLink, Link2 } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import type { Job } from "@/types";
import { apiJson } from "@/lib/api";
import { getStatusDisplay } from "@/lib/candidate-status";
import { NO_DESCRIPTION } from "@/lib/job-contract";
import CandidateDetailDialog from "@/components/candidates/candidate-detail-dialog";
import JobActionsMenu from "./job-actions-menu";
import { btnOutline, btnPrimary, btnQuiet, Detail, dialogCls, footerCls, StatusPill, useCopy, useJobPermissions } from "./jobs-ui";

interface JobViewModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  job: Job;
  onClose: () => void;
  /** Opens the edit window. The list owns it so the view and edit windows never stack inside each other. */
  onEdit?: () => void;
  onDelete?: () => void;
}

const md = {
  h1: (p: any) => <h3 className="lp-serif mb-2 mt-6 text-[28px] leading-tight text-[var(--lp-ink)] first:mt-0" {...strip(p)} />,
  h2: (p: any) => <h3 className="lp-serif mb-2 mt-6 text-[24px] leading-tight text-[var(--lp-ink)] first:mt-0" {...strip(p)} />,
  h3: (p: any) => <h4 className="mb-1.5 mt-5 text-[15px] font-semibold text-[var(--lp-ink)]" {...strip(p)} />,
  p: (p: any) => <p className="my-3 leading-relaxed" {...strip(p)} />,
  ul: (p: any) => <ul className="my-3 list-disc space-y-1.5 pl-5" {...strip(p)} />,
  ol: (p: any) => <ol className="my-3 list-decimal space-y-1.5 pl-5" {...strip(p)} />,
  li: (p: any) => <li className="pl-1" {...strip(p)} />,
  a: (p: any) => <a className="font-medium text-[var(--lp-green)] underline underline-offset-2" target="_blank" rel="noopener noreferrer" {...strip(p)} />,
  strong: (p: any) => <strong className="font-semibold text-[var(--lp-ink)]" {...strip(p)} />,
  blockquote: (p: any) => <blockquote className="my-3 border-l-2 border-[var(--lp-green)] pl-4 text-[var(--lp-muted)]" {...strip(p)} />,
  code: (p: any) => <code className="lp-mono rounded-[2px] bg-[rgba(22,20,15,0.07)] px-1 py-0.5 text-[13px]" {...strip(p)} />,
};
function strip({ node, inline, ...rest }: any) { return rest; }

function Block({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="border-t border-[var(--lp-line)] pt-4 first:border-t-0 first:pt-0">
      <h3 className="mb-2 text-[13px] font-medium text-[var(--lp-muted)]">{title}</h3>
      {children}
    </section>
  );
}

export default function JobViewModal({ open, onOpenChange, job, onClose, onEdit, onDelete }: JobViewModalProps) {
  const [candidateId, setCandidateId] = useState<string | null>(null);
  const { copied, copy } = useCopy();
  const { canEdit } = useJobPermissions(job);
  const applicationLink = `${window.location.origin}/apply/${job.id}`;

  const { data: team } = useQuery<Array<{ userId: string; fullName: string }>>({ queryKey: ["/api/team/members"], enabled: !!job.submittedBy });
  const submitter = team?.find((m) => m.userId === job.submittedBy)?.fullName ?? (job.submittedBy ? "A former team member" : null);

  const { data: candidates } = useQuery<any[]>({
    queryKey: ["/api/candidates", { jobId: job.id }],
    queryFn: async () => (await apiJson<{ items: any[] }>("GET", `/api/candidates?jobId=${job.id}&limit=200`)).items,
    enabled: open,
  });

  // generated descriptions open with the job title as a heading; the window header already shows it
  const body = (job.description ?? "").replace(new RegExp("^\\s*#\\s+" + job.title.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "\\s*\\n+", "i"), "");
  const skills = job.skills ?? [];
  const meta = [job.department, job.employmentType].filter(Boolean).join(" · ");

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className={`${dialogCls} sm:max-w-[1040px]`}>
        <DialogHeader className="space-y-3 border-b border-[var(--lp-line)] px-6 pb-5 pr-14 pt-6 text-left">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <StatusPill status={job.status} />
            {job.jobNumber != null && <span className="lp-mono text-[12px] text-[var(--lp-muted)]">Job #{job.jobNumber}</span>}
            {job.postedAt && <span className="text-[12px] text-[var(--lp-muted)]">Posted {format(new Date(job.postedAt), "d MMM yyyy")}</span>}
          </div>
          <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
            <div className="min-w-0">
              <DialogTitle className="lp-serif break-words text-[36px] font-normal leading-[1.05] tracking-normal">{job.title}</DialogTitle>
              <DialogDescription className="mt-2 text-[14px] text-[var(--lp-muted)]">{meta || "No department or role type set"}</DialogDescription>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              {onEdit && onDelete && <JobActionsMenu job={job} onEdit={onEdit} onDelete={onDelete} />}
            </div>
          </div>
        </DialogHeader>

        <div className="min-h-0 flex-1 overflow-y-auto">
          <div className="grid gap-x-10 gap-y-8 px-6 py-6 lg:grid-cols-[minmax(0,1fr)_320px]">
            <div className="min-w-0 space-y-8">
              <section aria-labelledby="jv-desc">
                <h2 id="jv-desc" className="sr-only">Description</h2>
                {body.trim() ? (
                  <div className="max-w-[68ch] text-[15px] text-[var(--lp-ink-2)]">
                    <ReactMarkdown components={md as any}>{body}</ReactMarkdown>
                  </div>
                ) : (
                  <p className="rounded-[3px] border border-dashed border-[var(--lp-line-strong)] px-4 py-6 text-[14px] text-[var(--lp-muted)]">{NO_DESCRIPTION}</p>
                )}
              </section>

              <section aria-labelledby="jv-people">
                <h2 id="jv-people" className="mb-3 flex items-baseline justify-between border-t border-[var(--lp-ink)] pt-3 text-[14px] font-semibold">
                  Applicants
                  <span className="lp-mono lp-tab text-[12px] font-normal text-[var(--lp-muted)]">{candidates ? candidates.length : job.candidateCount ?? 0}</span>
                </h2>
                {!candidates ? (
                  <div aria-hidden className="space-y-2">{[0, 1].map((i) => <div key={i} className="h-10 animate-pulse rounded-[2px] bg-[rgba(22,20,15,0.07)] motion-reduce:animate-none" />)}</div>
                ) : candidates.length === 0 ? (
                  <p className="text-[14px] leading-relaxed text-[var(--lp-muted)]">
                    {job.status === "active" ? "No one has applied yet. Share the application link to start receiving applications." : "Applicants will appear here once the job is active and people apply."}
                  </p>
                ) : (
                  <ul className="max-h-[320px] overflow-y-auto rounded-[3px] border border-[var(--lp-line)] bg-[var(--lp-card)]">
                    {candidates.map((c) => (
                      <li key={c.id} className="border-b border-[var(--lp-line)] last:border-b-0">
                        <button type="button" onClick={() => setCandidateId(c.id)} className="lp-focus flex w-full items-center gap-3 px-4 py-2.5 text-left transition-colors hover:bg-[var(--lp-paper)]">
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-[14px] font-medium text-[var(--lp-ink)]">{c.name}</span>
                            {c.email && <span className="block truncate text-[12px] text-[var(--lp-muted)]">{c.email}</span>}
                          </span>
                          {c.status && <span className="shrink-0 text-[12px] text-[var(--lp-ink-2)]">{getStatusDisplay(c.status).label}</span>}
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            </div>

            <aside className="min-w-0 space-y-5 lg:border-l lg:border-[var(--lp-line)] lg:pl-8" aria-label="Job details">
              {job.status === "active" ? (
                <Block title="Application link">
                  <p className="text-[12px] leading-relaxed text-[var(--lp-muted)]">Share this wherever you advertise the job.</p>
                  <code className="lp-mono mt-2 block break-all rounded-[3px] border border-[var(--lp-line)] bg-[var(--lp-card)] px-2.5 py-2 text-[12px] text-[var(--lp-ink)]">{applicationLink}</code>
                  <button type="button" onClick={() => void copy(applicationLink)} className={`${btnOutline} mt-2 w-full border-[var(--lp-green)] text-[var(--lp-green)]`}>
                    {copied ? (<><CheckCircle aria-hidden className="h-4 w-4" />Copied</>) : (<><Copy aria-hidden className="h-4 w-4" />Copy link</>)}
                  </button>
                </Block>
              ) : (
                <Block title="Application link">
                  <p className="flex items-start gap-2 text-[13px] leading-relaxed text-[var(--lp-muted)]"><Link2 aria-hidden className="mt-0.5 h-4 w-4 shrink-0" />The link works once the job is active. Until then, candidates cannot apply.</p>
                </Block>
              )}

              <Block title="Details">
                <dl>
                  <Detail label="Department">{job.department || "—"}</Detail>
                  <Detail label="Role type">{job.employmentType || "—"}</Detail>
                  <Detail label="Urgency">{job.urgency || "—"}</Detail>
                  <Detail label="Express review">{job.expressReview ? "On" : "Off"}</Detail>
                  <Detail label="Requested by">{submitter || "—"}</Detail>
                </dl>
              </Block>

              <Block title="Skills">
                {skills.length ? (
                  <ul className="flex flex-wrap gap-1.5">
                    {skills.map((s) => <li key={s} className="rounded-[3px] border border-[var(--lp-line-strong)] bg-[var(--lp-card)] px-2 py-1 text-[12px] text-[var(--lp-ink-2)]">{s}</li>)}
                  </ul>
                ) : <p className="text-[14px] text-[var(--lp-muted)]">None listed.</p>}
              </Block>

              {job.teamContext && (
                <Block title="About the team"><p className="whitespace-pre-wrap break-words text-[14px] leading-relaxed text-[var(--lp-ink-2)]">{job.teamContext}</p></Block>
              )}

              {job.hipeopleLink && /^https?:\/\//i.test(job.hipeopleLink) && (
                <Block title="Assessment">
                  <a href={job.hipeopleLink} target="_blank" rel="noopener noreferrer" className="lp-focus inline-flex items-start gap-1.5 break-all text-[13px] font-medium text-[var(--lp-green)] underline underline-offset-2">
                    <ExternalLink aria-hidden className="mt-0.5 h-3.5 w-3.5 shrink-0" />HiPeople assessment link
                  </a>
                </Block>
              )}
            </aside>
          </div>
        </div>

        <div className={footerCls}>
          <button type="button" className={btnQuiet} onClick={onClose}>Close</button>
          {canEdit && onEdit && <button type="button" className={btnPrimary} onClick={onEdit}>Edit job</button>}
        </div>
      </DialogContent>

      {candidateId && <CandidateDetailDialog candidateId={candidateId} isOpen onClose={() => setCandidateId(null)} />}
    </Dialog>
  );
}
