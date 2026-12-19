import { useEffect, useRef, useState, type ReactNode } from "react";
import { useMutation } from "@tanstack/react-query";
import { useAuth } from "@/hooks/use-auth";
import { useToast } from "@/hooks/use-toast";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { ApiError } from "@/lib/api";
import { Loader2 } from "lucide-react";
import {
  AlertDialog, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import type { Job, JobStatus } from "@/types";
import "@fontsource/geist-sans/400.css";
import "@fontsource/geist-sans/500.css";
import "@fontsource/geist-sans/600.css";
import "@fontsource/geist-mono/400.css";
import "@fontsource/geist-mono/500.css";
import "@fontsource/instrument-serif/400.css";
import "@/components/landing/landing.css";

/* ---------- shared look for every job window ---------- */

export const ROLE_TYPES = ["Full-time", "Part-time", "Contract", "Internship"];
// the saved value stays exactly as the server expects it; the label is split so it reads at a glance
export const URGENCY = [
  { value: "Critical (Need ASAP)", name: "Critical", hint: "Need ASAP" },
  { value: "High (Within 2 weeks)", name: "High", hint: "Within 2 weeks" },
  { value: "Normal (Within a month)", name: "Normal", hint: "Within a month" },
  { value: "Low (Ongoing)", name: "Low", hint: "Ongoing" },
];

export const dialogCls = "lp-root flex max-h-[92vh] w-[calc(100vw-1.5rem)] flex-col gap-0 overflow-hidden rounded-[6px] border-[var(--lp-line-strong)] bg-[var(--lp-paper)] p-0 text-[var(--lp-ink)] shadow-[0_24px_60px_rgba(22,20,15,0.28)] sm:rounded-[6px]";
export const dialogHeaderCls = "space-y-2 border-b border-[var(--lp-line)] px-6 pb-5 pr-14 pt-6";
export const dialogTitleCls = "lp-serif text-[34px] font-normal leading-none tracking-normal";
export const dialogDescCls = "max-w-[56ch] text-[14px] leading-relaxed text-[var(--lp-muted)]";
export const footerCls = "flex flex-col-reverse gap-2 border-t border-[var(--lp-line)] bg-[var(--lp-paper-2)] px-6 py-4 sm:flex-row sm:items-center sm:justify-end";
export const field = "h-11 w-full rounded-[3px] border border-[var(--lp-line-strong)] bg-[var(--lp-card)] px-3 text-[15px] md:text-[15px] text-[var(--lp-ink)] shadow-none placeholder:text-[rgba(107,102,91,0.75)] focus-visible:border-[var(--lp-green)] focus-visible:ring-2 focus-visible:ring-[rgba(30,77,59,0.25)] focus-visible:ring-offset-0 disabled:opacity-60";
export const labelCls = "mb-1.5 block text-[13px] font-medium text-[var(--lp-ink-2)]";
export const hintCls = "mt-1.5 text-[12px] leading-relaxed text-[var(--lp-muted)]";
export const btnPrimary = "lp-focus inline-flex h-11 items-center justify-center gap-2 rounded-[3px] bg-[var(--lp-green)] px-5 text-[14px] font-medium text-[var(--lp-paper)] transition-colors hover:bg-[#173d2f] disabled:bg-[rgba(30,77,59,0.5)]";
export const btnQuiet = "lp-focus inline-flex h-11 items-center justify-center gap-2 rounded-[3px] px-5 text-[14px] font-medium text-[var(--lp-ink-2)] transition-colors hover:bg-[rgba(22,20,15,0.06)] disabled:opacity-50";
export const btnOutline = "lp-focus inline-flex h-9 items-center justify-center gap-2 rounded-[3px] border border-[var(--lp-line-strong)] bg-[var(--lp-card)] px-3 text-[13px] font-medium text-[var(--lp-ink)] transition-colors hover:border-[var(--lp-ink)] disabled:opacity-50";
export const btnDanger = "lp-focus inline-flex h-11 items-center justify-center gap-2 rounded-[3px] bg-[var(--lp-signal)] px-5 text-[14px] font-medium text-[var(--lp-paper)] transition-colors hover:bg-[#a93822] disabled:opacity-60";

/** Native radio buttons dressed as tiles, so arrow keys and screen readers work as they should. */
export function Choice({ legend, name, value, onChange, options, disabled, cols }: {
  legend: string; name: string; value: string; onChange: (v: string) => void; disabled?: boolean; cols: string;
  options: { value: string; name: string; hint?: string }[];
}) {
  return (
    <fieldset disabled={disabled}>
      <legend className={labelCls}>{legend}</legend>
      <div className={`grid gap-2 ${cols}`}>
        {options.map((o) => (
          <label key={o.value} className="relative cursor-pointer">
            <input type="radio" name={name} value={o.value} checked={value === o.value} onChange={() => onChange(o.value)} className="peer sr-only" />
            <span className="block rounded-[3px] border border-[var(--lp-line-strong)] bg-[var(--lp-card)] px-3 py-2.5 text-[14px] leading-tight text-[var(--lp-ink-2)] transition-colors hover:border-[var(--lp-ink)] peer-checked:border-[var(--lp-green)] peer-checked:bg-[var(--lp-green-soft)] peer-checked:shadow-[inset_0_0_0_1px_var(--lp-green)] peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-[var(--lp-green)] peer-disabled:opacity-60">
              <span className="block font-medium text-[var(--lp-ink)]">{o.name}</span>
              {o.hint && <span className="mt-0.5 block text-[12px] text-[var(--lp-muted)]">{o.hint}</span>}
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/* ---------- status ---------- */

const STATUS: Record<JobStatus, { label: string; dot: string }> = {
  active: { label: "Active", dot: "bg-[var(--lp-green)]" },
  draft: { label: "Draft", dot: "bg-[var(--lp-amber)]" },
  review: { label: "In review", dot: "bg-[var(--lp-amber)]" },
  closed: { label: "Closed", dot: "bg-[var(--lp-muted)]" },
};
export const statusLabel = (s: string) => STATUS[s as JobStatus]?.label ?? s.charAt(0).toUpperCase() + s.slice(1);

/** A status is a word with a dot, not a coloured badge. */
export function StatusPill({ status }: { status: string }) {
  const s = STATUS[status as JobStatus];
  return (
    <span className="inline-flex items-center gap-2 text-[13px] text-[var(--lp-ink-2)]">
      <span aria-hidden className={`h-[7px] w-[7px] rounded-full ${s?.dot ?? "bg-[var(--lp-muted)]"}`} />
      {statusLabel(status)}
    </span>
  );
}

/* ---------- permissions (the server enforces these; the screen only avoids offering what would be refused) ---------- */

export function useJobPermissions(job?: Pick<Job, "status" | "candidateCount"> | null) {
  const { user } = useAuth();
  const role = user?.role ?? "";
  const canEdit = ["admin", "ceo", "coo", "director", "projectManager"].includes(role);
  const canPublish = ["admin", "ceo", "coo", "director"].includes(role);
  let deleteBlocked: string | null = null;
  let canDelete = canEdit;
  if (canEdit && !canPublish && job && (job.status === "active" || job.status === "closed" || (job.candidateCount ?? 0) > 0)) {
    canDelete = false;
    deleteBlocked = "Only a director or above can delete a job that is live, closed or has applicants.";
  }
  return { canEdit, canPublish, canDelete, deleteBlocked };
}

/* ---------- delete ---------- */

export function useDeleteJob(onDeleted?: () => void) {
  const { toast } = useToast();
  return useMutation({
    mutationFn: async (job: Pick<Job, "id" | "title">) => { await apiRequest("DELETE", `/api/jobs/${job.id}`); return job; },
    onSuccess: (job) => {
      void queryClient.invalidateQueries({ queryKey: ["/api/jobs"] });
      void queryClient.invalidateQueries({ queryKey: ["/api/candidates"] });
      // dashboard numbers and charts also count jobs
      void queryClient.invalidateQueries({ predicate: (q) => typeof q.queryKey[0] === "string" && (q.queryKey[0] as string).startsWith("/api/analytics") });
      toast({ title: "Job deleted", description: `“${job.title}” was removed.` });
      onDeleted?.();
    },
    onError: (e: Error) => {
      const refused = e instanceof ApiError && e.status === 403;
      toast({
        title: "The job was not deleted",
        description: refused ? "Only a director or above can delete a job that is live, closed or has applicants." : e.message,
        variant: "destructive",
      });
    },
  });
}

export function DeleteJobDialog({ job, open, onOpenChange, onDeleted }: { job: Job | null; open: boolean; onOpenChange: (o: boolean) => void; onDeleted?: () => void }) {
  const del = useDeleteJob(() => { onOpenChange(false); onDeleted?.(); });
  if (!job) return null;
  const n = job.candidateCount ?? 0;
  return (
    <AlertDialog open={open} onOpenChange={(o) => { if (!del.isPending) onOpenChange(o); }}>
      <AlertDialogContent className="lp-root w-[calc(100vw-1.5rem)] gap-0 rounded-[6px] border-[var(--lp-line-strong)] bg-[var(--lp-paper)] p-0 text-[var(--lp-ink)] sm:max-w-[460px] sm:rounded-[6px]">
        <AlertDialogHeader className="space-y-3 px-6 pb-5 pt-6 text-left">
          <AlertDialogTitle className="lp-serif text-[30px] font-normal leading-tight tracking-normal">Delete this job?</AlertDialogTitle>
          <AlertDialogDescription asChild>
            <div className="space-y-2 text-[14px] leading-relaxed [&>p]:text-[var(--lp-ink-2)]">
              <p><span className="font-medium text-[var(--lp-ink)]">{job.title}</span> will be removed from your job list{job.status === "active" ? ", and its application link will stop working" : ""}.</p>
              {n > 0 && <p>The {n} {n === 1 ? "person" : "people"} who applied {n === 1 ? "is" : "are"} not deleted and stay in Candidates.</p>}
              <p className="!text-[var(--lp-muted)]">This cannot be undone from the app.</p>
            </div>
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter className={`${footerCls} space-x-0`}>
          <button type="button" className={btnQuiet} disabled={del.isPending} onClick={() => onOpenChange(false)}>Keep job</button>
          <button type="button" className={btnDanger} disabled={del.isPending} onClick={() => del.mutate(job)}>
            {del.isPending ? (<><Loader2 aria-hidden className="h-4 w-4 animate-spin" />Deleting…</>) : "Delete job"}
          </button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

/** A labelled value in the details list. */
export function Detail({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[7.5rem_1fr] gap-x-3 border-b border-[var(--lp-line)] py-2.5 text-[14px] last:border-b-0">
      <dt className="text-[var(--lp-muted)]">{label}</dt>
      <dd className="min-w-0 break-words text-[var(--lp-ink)]">{children}</dd>
    </div>
  );
}

/** Copy text and flash a confirmation for two seconds. */
export function useCopy() {
  const { toast } = useToast();
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);
  const copy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      toast({ title: "Link copied", description: "The application link is on your clipboard." });
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => setCopied(false), 2000);
    } catch {
      toast({ title: "Could not copy", description: "Select the link and copy it by hand.", variant: "destructive" });
    }
  };
  return { copied, copy };
}
