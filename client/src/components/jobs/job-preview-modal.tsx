import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useMutation } from "@tanstack/react-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { Loader2, CheckCircle, Link2, Copy } from "lucide-react";
import { Job } from "@/types";
import { useCopy } from "./jobs-ui";
import "@/components/landing/landing.css";
import { useAuth } from "@/hooks/use-auth";

interface JobPreviewModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  job: Job;
  onClose: () => void;
}

export default function JobPreviewModal({ 
  open, 
  onOpenChange, 
  job, 
  onClose 
}: JobPreviewModalProps) {
  const { toast } = useToast();
  const { user } = useAuth();
  const canPublish = ["admin", "ceo", "coo", "director"].includes(user?.role ?? "");
  const { copied: applicationLinkCopied, copy } = useCopy();
  
  // Generate application link
  const applicationLink = `${window.location.origin}/apply/${job.id}`;
  
  const handleCopyApplicationLink = () => { void copy(applicationLink); };
  
  const approveJobMutation = useMutation({
    mutationFn: async (jobId: string) => {
      const res = await apiRequest("POST", `/api/jobs/${jobId}/approve`, {});
      return await res.json();
    },
    onSuccess: () => {
      // Invalidate jobs query to refresh jobs list
      queryClient.invalidateQueries({ queryKey: ['/api/jobs'] });
      
      toast({
        title: "Job activated",
        description: "The job has been activated and is now accepting applications.",
      });
      
      onClose();
    },
    onError: (error: Error) => {
      toast({
        title: "Failed to activate job",
        description: error.message,
        variant: "destructive",
      });
    },
  });

  const handleApproveAndPost = () => {
    approveJobMutation.mutate(job.id);
  };

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!approveJobMutation.isPending) onOpenChange(o); }}>
      <DialogContent className="lp-root flex max-h-[92vh] w-[calc(100vw-1.5rem)] flex-col gap-0 overflow-hidden rounded-[6px] border-[var(--lp-line-strong)] bg-[var(--lp-paper)] p-0 text-[var(--lp-ink)] shadow-[0_24px_60px_rgba(22,20,15,0.28)] sm:max-w-[760px] sm:rounded-[6px]">
        <DialogHeader className="space-y-2 border-b border-[var(--lp-line)] px-6 pb-5 pr-14 pt-6">
          <DialogTitle className="lp-serif text-[34px] font-normal leading-none tracking-normal">Review the job description</DialogTitle>
          <DialogDescription className="max-w-[56ch] text-[14px] leading-relaxed text-[var(--lp-muted)]">
            {canPublish ? "This is saved as a draft. Activate it when you are happy, and candidates can start applying." : "This is saved as a draft. Someone with approval rights can activate it so candidates can apply."}
          </DialogDescription>
        </DialogHeader>

        <div className="min-h-0 flex-1 space-y-6 overflow-y-auto px-6 py-6">
          <article className="rounded-[3px] border border-[var(--lp-line)] bg-[var(--lp-card)] px-5 py-5">
            <h2 className="lp-serif text-[30px] leading-tight">{job.title}</h2>
            {job.employmentType && <p className="mt-1 text-[13px] text-[var(--lp-muted)]">{job.employmentType}</p>}
            <div className="mt-4 border-t border-[var(--lp-line)] pt-4 text-[15px] leading-relaxed text-[var(--lp-ink-2)]">
              {(job.description ?? "").split("\n").map((line, index) => {
                if (line.startsWith("# ")) {
                  return <h3 key={index} className="lp-serif mt-5 text-[26px] leading-tight text-[var(--lp-ink)]">{line.substring(2)}</h3>;
                } else if (line.startsWith("## ")) {
                  return <h4 key={index} className="mt-5 text-[16px] font-semibold text-[var(--lp-ink)]">{line.substring(3)}</h4>;
                } else if (line.startsWith("- ")) {
                  return <li key={index} className="ml-5 list-disc">{line.substring(2)}</li>;
                } else if (line.trim() === "") {
                  return <div key={index} className="h-2" />;
                } else {
                  return <p key={index}>{line}</p>;
                }
              })}
            </div>
          </article>

          {job.hipeopleLink && (
            <div className="flex items-start gap-3 text-[13px]">
              <CheckCircle aria-hidden className="mt-0.5 h-[18px] w-[18px] shrink-0 text-[var(--lp-green)]" />
              <div className="min-w-0">
                <p className="font-medium text-[var(--lp-ink)]">Assessment link created</p>
                <p className="mt-0.5 break-all text-[12px] text-[var(--lp-muted)]">{job.hipeopleLink}</p>
              </div>
            </div>
          )}

          <div className="rounded-[3px] border border-[var(--lp-line)] bg-[var(--lp-green-soft)] p-4">
            <div className="flex items-start gap-3">
              <Link2 aria-hidden className="mt-0.5 h-[18px] w-[18px] shrink-0 text-[var(--lp-green)]" />
              <div className="min-w-0 flex-1">
                <p className="text-[14px] font-medium text-[var(--lp-ink)]">Application link</p>
                <p className="mt-0.5 text-[12px] leading-relaxed text-[var(--lp-ink-2)]">Share this link wherever you advertise the job. Candidates apply directly through HireOS.</p>
                <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-center">
                  <code className="lp-mono min-w-0 flex-1 break-all rounded-[3px] border border-[var(--lp-line)] bg-[var(--lp-card)] px-2.5 py-2 text-[12px] text-[var(--lp-ink)]">{applicationLink}</code>
                  <button
                    type="button"
                    onClick={handleCopyApplicationLink}
                    className="lp-focus inline-flex h-9 shrink-0 items-center justify-center gap-2 rounded-[3px] border border-[var(--lp-green)] px-3 text-[13px] font-medium text-[var(--lp-green)] transition-colors hover:bg-[rgba(30,77,59,0.08)]"
                  >
                    {applicationLinkCopied ? (<><CheckCircle aria-hidden className="h-4 w-4" />Copied</>) : (<><Copy aria-hidden className="h-4 w-4" />Copy link</>)}
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>

        <div className="flex flex-col-reverse gap-2 border-t border-[var(--lp-line)] bg-[var(--lp-paper-2)] px-6 py-4 sm:flex-row sm:items-center sm:justify-end">
          <button
            type="button"
            onClick={onClose}
            disabled={approveJobMutation.isPending}
            className="lp-focus h-11 rounded-[3px] px-5 text-[14px] font-medium text-[var(--lp-ink-2)] transition-colors hover:bg-[rgba(22,20,15,0.06)] disabled:opacity-50"
          >
            Keep as draft
          </button>
          {canPublish && (
            <button
              type="button"
              onClick={handleApproveAndPost}
              disabled={approveJobMutation.isPending}
              className="lp-focus inline-flex h-11 items-center justify-center gap-2 rounded-[3px] bg-[var(--lp-green)] px-5 text-[14px] font-medium text-[var(--lp-paper)] transition-colors hover:bg-[#173d2f] disabled:bg-[rgba(30,77,59,0.5)]"
            >
              {approveJobMutation.isPending ? (<><Loader2 aria-hidden className="h-4 w-4 animate-spin" />Activating…</>) : "Activate job"}
            </button>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
