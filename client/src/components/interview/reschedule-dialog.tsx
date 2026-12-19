import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { Input } from "@/components/ui/input";
import { apiJson, queryClient } from "@/lib/queryClient";
import { ApiError } from "@/lib/api";
import { useToast } from "@/hooks/use-toast";
import { useReadiness } from "@/lib/readiness";
import { refreshCandidates } from "@/lib/candidate-actions";
import { Checklist, Outcome, Requirement, Shell } from "@/components/candidates/action-dialogs";
import { btnPrimary, btnQuiet, Choice, field, hintCls, labelCls } from "@/components/jobs/jobs-ui";
import type { Interview } from "@/types";

const errMsg = (e: unknown) => (e instanceof ApiError || e instanceof Error ? e.message : "Something went wrong");
/** A Date as the "yyyy-MM-ddTHH:mm" text a datetime-local input wants, in the person's own time zone. */
const toLocalInput = (iso: string | null) => (iso ? new Date(new Date(iso).getTime() - new Date(iso).getTimezoneOffset() * 60000).toISOString().slice(0, 16) : "");

/** Move an interview to a new time, and (if the person chooses) email the candidate the new time. Nothing is saved if the email cannot be queued. */
export default function RescheduleDialog({ interview, open, onOpenChange }: { interview: Interview; open: boolean; onOpenChange: (o: boolean) => void }) {
  const { toast } = useToast();
  const r = useReadiness(open);
  const [when, setWhen] = useState(toLocalInput(interview.scheduledAt));
  const [videoUrl, setVideoUrl] = useState(interview.videoUrl ?? "");
  const [tell, setTell] = useState<"email" | "none">("email");
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const notify = r.email.ok && tell === "email" && !!when;
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;

  const save = useMutation({
    mutationFn: () => {
      const at = new Date(when);
      if (!when || Number.isNaN(at.getTime())) throw new Error("Pick a date and time");
      const link = videoUrl.trim();
      if (link && !/^https:\/\//i.test(link)) throw new Error("The video link must start with https://");
      return apiJson<{ emailStatus?: string }>("PATCH", `/api/interviews/${interview.id}`, {
        scheduledAt: at.toISOString(), status: "scheduled", videoUrl: link || null,
        ...(notify ? { notifyCandidate: true, timeZone: zone } : {}),
      });
    },
    onSuccess: (res) => {
      queryClient.invalidateQueries({ predicate: (q) => typeof q.queryKey[0] === "string" && ((q.queryKey[0] as string).startsWith("/api/interviews") || (q.queryKey[0] as string).startsWith("/api/analytics")) });
      refreshCandidates(interview.candidateId);
      if (res?.emailStatus === "queued") setDone(true);
      else { toast({ title: "Interview moved", description: `${interview.candidateName ?? "The candidate"} was not emailed.` }); onOpenChange(false); }
    },
    onError: (e) => setError(errMsg(e)),
  });

  const candidate = { id: interview.candidateId, name: interview.candidateName ?? "Candidate", status: "" };
  return (
    <Shell open={open} onOpenChange={onOpenChange} title="Reschedule interview" intro="Pick the new time. The candidate is only emailed if you choose to." candidate={candidate} busy={save.isPending}
      footer={done ? <button type="button" className={btnPrimary} onClick={() => onOpenChange(false)}>Done</button> : (
        <>
          <button type="button" className={btnQuiet} onClick={() => onOpenChange(false)} disabled={save.isPending}>Cancel</button>
          <button type="button" className={btnPrimary} disabled={save.isPending || r.loading} onClick={() => { setError(null); save.mutate(); }}>
            {save.isPending ? (<><Loader2 aria-hidden className="h-4 w-4 animate-spin" />Saving…</>) : notify ? "Move and email the new time" : "Move interview"}
          </button>
        </>
      )}>
      {done ? (
        <Outcome tone="ok" title="Interview moved, email queued">
          <p>{candidate.name} is being sent the new time from your Gmail. HireOS hands it to Gmail but cannot see whether it reaches their inbox. The Emails tab on their profile shows its status.</p>
        </Outcome>
      ) : (
        <>
          <div>
            <label htmlFor="rs-when" className={labelCls}>New date and time</label>
            <Input id="rs-when" type="datetime-local" className={field} value={when} min={toLocalInput(new Date().toISOString())} onChange={(e) => setWhen(e.target.value)} />
            <p className={hintCls}>Entered in your time zone ({zone}).</p>
          </div>
          <div>
            <label htmlFor="rs-url" className={labelCls}>Video call link <span className="font-normal text-[var(--lp-muted)]">(optional)</span></label>
            <Input id="rs-url" type="url" className={field} placeholder="https://" value={videoUrl} onChange={(e) => setVideoUrl(e.target.value)} />
          </div>
          <Checklist onRecheck={r.recheck} rechecking={r.rechecking} warn={r.senderDown ? "The background sender is not running, so email will wait in the queue until it starts." : null}>
            <Requirement loading={r.loading} ok={r.email.ok} title="Gmail to send the new time" detail={r.email.ok ? r.email.detail : `${r.email.detail} Without it the interview can still be moved, but the candidate is not told.`} onLeave={() => onOpenChange(false)} />
          </Checklist>
          <Choice legend="Tell the candidate?" name={`rs-tell-${interview.id}`} value={notify ? "email" : "none"} onChange={(v) => setTell(v as "email" | "none")} cols="grid-cols-1 sm:grid-cols-2" disabled={!r.email.ok}
            options={[{ value: "email", name: "Email the new time", hint: "Time and call link, from your Gmail" }, { value: "none", name: "Do not email", hint: "Move it quietly" }]} />
          {error && <p role="alert" className="text-[13px] text-[var(--lp-signal)]">{error}</p>}
        </>
      )}
    </Shell>
  );
}
