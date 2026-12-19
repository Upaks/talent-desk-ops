import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { apiJson, queryClient } from "@/lib/queryClient";
import { ApiError } from "@/lib/api";
import { useToast } from "@/hooks/use-toast";
import { refreshCandidates } from "@/lib/candidate-actions";
import { Shell } from "@/components/candidates/action-dialogs";
import { btnPrimary, btnQuiet, field, hintCls, labelCls } from "@/components/jobs/jobs-ui";
import type { Interview } from "@/types";

interface Member { userId: string; fullName: string; status: string }
const NONE = "";

/** Hand an interview to someone else without touching its time. Project managers and above only (the server enforces it). */
export default function ChangeInterviewerDialog({ interview, open, onOpenChange }: { interview: Interview; open: boolean; onOpenChange: (o: boolean) => void }) {
  const { toast } = useToast();
  const [who, setWho] = useState<string>(interview.interviewerId ?? NONE);
  const [error, setError] = useState<string | null>(null);
  const { data: members, isLoading, isError } = useQuery<Member[]>({ queryKey: ["/api/team/members"], enabled: open });
  const people = (Array.isArray(members) ? members : []).filter((m) => m.status === "active");
  const unchanged = who === (interview.interviewerId ?? NONE);
  const target = people.find((m) => m.userId === who)?.fullName;

  const save = useMutation({
    mutationFn: () => {
      if (!who) throw new Error("Choose who will run this interview");
      return apiJson("PATCH", `/api/interviews/${interview.id}`, { interviewerId: who });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ predicate: (q) => typeof q.queryKey[0] === "string" && ((q.queryKey[0] as string).startsWith("/api/interviews") || (q.queryKey[0] as string).startsWith("/api/notifications")) });
      refreshCandidates(interview.candidateId);
      toast({ title: "Interviewer changed", description: `${target ?? "The new interviewer"} now has the interview with ${interview.candidateName ?? "the candidate"}.` });
      onOpenChange(false);
    },
    onError: (e) => setError(e instanceof ApiError || e instanceof Error ? e.message : "Something went wrong"),
  });

  const candidate = { id: interview.candidateId, name: interview.candidateName ?? "Candidate", status: "" };
  return (
    <Shell open={open} onOpenChange={onOpenChange} title="Change interviewer" intro="Hand this interview to someone else. The date and time stay as they are." candidate={candidate} busy={save.isPending}
      footer={(
        <>
          <button type="button" className={btnQuiet} onClick={() => onOpenChange(false)} disabled={save.isPending}>Cancel</button>
          <button type="button" className={btnPrimary} disabled={save.isPending || isLoading || isError || unchanged || !who} onClick={() => { setError(null); save.mutate(); }}>
            {save.isPending ? (<><Loader2 aria-hidden className="h-4 w-4 animate-spin" />Saving…</>) : "Change interviewer"}
          </button>
        </>
      )}>
      <div>
        <label htmlFor="ci-who" className={labelCls}>Interviewer</label>
        <select id="ci-who" value={who} onChange={(e) => { setWho(e.target.value); setError(null); }} disabled={isLoading || isError} aria-describedby="ci-hint" className={`${field} lp-focus`}>
          {!interview.interviewerId && <option value={NONE}>No interviewer yet</option>}
          {interview.interviewerId && !people.some((m) => m.userId === interview.interviewerId) && !isLoading && <option value={interview.interviewerId} disabled>{interview.interviewerName ?? "Former member"} (no longer active)</option>}
          {people.map((m) => <option key={m.userId} value={m.userId}>{m.fullName}{m.userId === interview.interviewerId ? " (current)" : ""}</option>)}
        </select>
        {isError && <p role="alert" className="mt-1.5 text-[13px] text-[var(--lp-signal)]">The team list could not be loaded. Close this window and try again.</p>}
        <p id="ci-hint" className={hintCls}>{interview.interviewerName ? `Now with ${interview.interviewerName}.` : "Nobody is assigned yet."}</p>
      </div>
      <div role="note" className="rounded-[3px] border border-[var(--lp-line)] bg-[var(--lp-card)] p-3 text-[13px] leading-relaxed text-[var(--lp-ink-2)]">
        <p>The new interviewer will see this interview with its notes and call link, and can give feedback on it. Hiring managers lose access when they are no longer the interviewer. Everyone in the workspace sees a short notification that the interviewer changed. The candidate is not emailed.</p>
      </div>
      {error && <p role="alert" className="text-[13px] text-[var(--lp-signal)]">{error}</p>}
    </Shell>
  );
}
