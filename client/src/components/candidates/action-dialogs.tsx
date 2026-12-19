import { useState, type ReactNode } from "react";
import { Link } from "wouter";
import { useMutation, useQuery } from "@tanstack/react-query";
import { AlertTriangle, CheckCircle2, Copy, Loader2, RefreshCw, XCircle } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { apiJson, queryClient } from "@/lib/queryClient";
import { ApiError } from "@/lib/api";
import { useToast } from "@/hooks/use-toast";
import { refreshCandidates } from "@/lib/candidate-actions";
import { useReadiness } from "@/lib/readiness";
import { canPickTime, type CandidateAction } from "@/lib/candidate-rules";
import { getStatusDisplay } from "@/lib/candidate-status";
import { Avatar, StagePill } from "./candidate-ui";
import {
  btnDanger, btnOutline, btnPrimary, btnQuiet, Choice, dialogCls, dialogDescCls, dialogHeaderCls, dialogTitleCls, field, footerCls, hintCls, labelCls, useCopy,
} from "@/components/jobs/jobs-ui";

export interface ActionCandidate { id: string; name: string; email?: string; status: string; jobTitle?: string | null; job?: { title: string } | null }

/* ------------------------------------------------------------------------------------------------
   How these windows keep a candidate's stage honest
   1. Before anything happens, check that this person's setup can do what the action promises
      (Gmail for email, a calendar for a booking link). A missing piece blocks the action and says how to fix it.
   2. The person chooses explicitly: email the candidate, or do not. "Do not" is never the silent fallback.
   3. After the action, say exactly what happened. If email was wanted and could not be queued, say so plainly,
      keep the personal link at hand and offer to try again.
   ------------------------------------------------------------------------------------------------ */

const REASON: Record<string, string> = {
  gmail_not_connected: "your Gmail is not connected",
  no_booking_link: "you have no connected calendar for booking",
  sender_not_allowed: "your role cannot send email",
};
const reasonText = (s?: string) => REASON[s ?? ""] ?? "the email could not be queued";

export function Shell({ open, onOpenChange, title, intro, candidate, busy, children, footer }: {
  open: boolean; onOpenChange: (o: boolean) => void; title: string; intro: string; candidate: ActionCandidate; busy?: boolean; children: ReactNode; footer: ReactNode;
}) {
  const job = candidate.jobTitle ?? candidate.job?.title;
  return (
    <Dialog open={open} onOpenChange={(o) => { if (!busy) onOpenChange(o); }}>
      <DialogContent className={`${dialogCls} sm:max-w-[600px]`}>
        <DialogHeader className={dialogHeaderCls}>
          <DialogTitle className={dialogTitleCls}>{title}</DialogTitle>
          <DialogDescription className={dialogDescCls}>{intro}</DialogDescription>
          <div className="flex items-center gap-3 pt-2">
            <Avatar name={candidate.name} size={36} />
            <div className="min-w-0">
              <p className="truncate text-[14px] font-medium text-[var(--lp-ink)]">{candidate.name}</p>
              <p className="truncate text-[12px] text-[var(--lp-muted)]">{[job, candidate.status ? getStatusDisplay(candidate.status).label : null].filter(Boolean).join(" · ")}</p>
            </div>
          </div>
        </DialogHeader>
        <div className="min-h-0 flex-1 space-y-6 overflow-y-auto px-6 py-6">{children}</div>
        <div className={footerCls}>{footer}</div>
      </DialogContent>
    </Dialog>
  );
}

/** One line of the pre-flight list: what is needed, whether it is in place, and how to fix it. */
export function Requirement({ ok, loading, title, detail, onLeave }: { ok: boolean; loading?: boolean; title: string; detail: string; onLeave?: () => void }) {
  return (
    <li className="flex items-start gap-3 py-3">
      {loading ? <Loader2 aria-hidden className="mt-0.5 h-[18px] w-[18px] shrink-0 animate-spin text-[var(--lp-muted)]" />
        : ok ? <CheckCircle2 aria-hidden className="mt-0.5 h-[18px] w-[18px] shrink-0 text-[var(--lp-green)]" />
        : <XCircle aria-hidden className="mt-0.5 h-[18px] w-[18px] shrink-0 text-[var(--lp-signal)]" />}
      <div className="min-w-0 flex-1">
        <p className="text-[14px] font-medium text-[var(--lp-ink)]">{title}<span className="sr-only">{loading ? ", checking" : ok ? ", ready" : ", not ready"}</span></p>
        <p className="mt-0.5 text-[13px] leading-relaxed text-[var(--lp-muted)]">{loading ? "Checking…" : detail}</p>
        {!loading && !ok && (
          <Link href="/integrations" onClick={onLeave} className="lp-focus lp-link mt-1 inline-block text-[13px] font-medium text-[var(--lp-green)]">Open Integrations to connect</Link>
        )}
      </div>
    </li>
  );
}

export function Checklist({ children, onRecheck, rechecking, warn }: { children: ReactNode; onRecheck: () => void; rechecking: boolean; warn?: string | null }) {
  return (
    <section aria-label="Before you continue">
      <div className="mb-1 flex items-center justify-between">
        <h3 className="text-[13px] font-medium text-[var(--lp-muted)]">Before you continue</h3>
        <button type="button" onClick={onRecheck} disabled={rechecking} className="lp-focus inline-flex items-center gap-1.5 rounded-[3px] px-1.5 py-1 text-[12px] font-medium text-[var(--lp-green)] hover:bg-[rgba(30,77,59,0.08)] disabled:opacity-60">
          <RefreshCw aria-hidden className={`h-3.5 w-3.5 ${rechecking ? "animate-spin" : ""}`} />Check again
        </button>
      </div>
      <ul className="divide-y divide-[var(--lp-line)] rounded-[3px] border border-[var(--lp-line)] bg-[var(--lp-card)] px-4">{children}</ul>
      {warn && <p role="status" className="mt-2 flex items-start gap-2 text-[13px] leading-relaxed text-[var(--lp-ink-2)]"><AlertTriangle aria-hidden className="mt-0.5 h-4 w-4 shrink-0 text-[var(--lp-amber)]" />{warn}</p>}
    </section>
  );
}

export function Outcome({ tone, title, children }: { tone: "ok" | "warn"; title: string; children?: ReactNode }) {
  return (
    <div role="status" className={`rounded-[3px] border p-4 ${tone === "ok" ? "border-[var(--lp-green)] bg-[var(--lp-green-soft)]" : "border-[var(--lp-amber)] bg-[rgba(183,121,31,0.1)]"}`}>
      <p className="flex items-center gap-2 text-[15px] font-medium text-[var(--lp-ink)]">
        {tone === "ok" ? <CheckCircle2 aria-hidden className="h-5 w-5 text-[var(--lp-green)]" /> : <AlertTriangle aria-hidden className="h-5 w-5 text-[var(--lp-amber)]" />}{title}
      </p>
      {children && <div className="mt-2 space-y-2 text-[14px] leading-relaxed text-[var(--lp-ink-2)]">{children}</div>}
    </div>
  );
}

function LinkBox({ link }: { link: string }) {
  const { copied, copy } = useCopy();
  return (
    <div>
      <p className="mb-1.5 text-[13px] font-medium text-[var(--lp-ink-2)]">Personal booking link</p>
      <code className="lp-mono block break-all rounded-[3px] border border-[var(--lp-line)] bg-[var(--lp-card)] px-2.5 py-2 text-[12px] text-[var(--lp-ink)]">{link}</code>
      <button type="button" onClick={() => void copy(link)} className={`${btnOutline} mt-2`}>
        {copied ? (<><CheckCircle2 aria-hidden className="h-4 w-4" />Copied</>) : (<><Copy aria-hidden className="h-4 w-4" />Copy link</>)}
      </button>
    </div>
  );
}

const errMsg = (e: unknown) => (e instanceof ApiError || e instanceof Error ? e.message : "Something went wrong");

/* ------------------------------------------------------------------ invite to interview */

type Readiness = ReturnType<typeof useReadiness>;

function useInvitePanel(candidate: ActionCandidate, open: boolean, onOpenChange: (o: boolean) => void, r: Readiness) {
  const { toast } = useToast();
  const [choice, setChoice] = useState<"email" | "link">("email");
  const [result, setResult] = useState<null | { emailStatus?: string; bookingLink?: string; sent: boolean }>(null);
  const again = candidate.status === "interview_1_sent";
  const effective = r.email.ok ? choice : "link"; // without Gmail the only honest option is the link
  const ready = !r.loading && !r.failed && r.booking.ok;

  const invite = useMutation({
    mutationFn: (sendEmail: boolean) => apiJson<{ emailStatus?: string; bookingLink?: string }>("POST", `/api/candidates/${candidate.id}/invite-to-interview`, { sendEmail }),
    onSuccess: (res, sendEmail) => { refreshCandidates(candidate.id); setResult({ ...res, sent: sendEmail }); },
    onError: (e) => toast({ title: "The invitation was not sent", description: errMsg(e), variant: "destructive" }),
  });

  const close = (o: boolean) => { if (!o) { setResult(null); setChoice("email"); } onOpenChange(o); };

  let body: ReactNode, footer: ReactNode;
  if (result) {
    const queued = result.emailStatus === "queued";
    const noLink = !result.bookingLink && !queued;
    body = (
      <>
        {noLink ? (
          <Outcome tone="warn" title="The stage changed, but no booking link was created">
            <p>{candidate.name} is now at 1st Interview Invited, but nothing was sent and there is no link to share. Connect a calendar in Integrations, then press “Try sending again”.</p>
          </Outcome>
        ) : queued ? (
          <Outcome tone="ok" title="Invitation queued">
            <p>An email with a personal booking link is on its way to {candidate.name}, sent from your Gmail. HireOS hands it to Gmail but cannot see whether it reaches their inbox.</p>
          </Outcome>
        ) : result.sent ? (
          <Outcome tone="warn" title="The stage changed, but no email went out">
            <p>We could not send the email because {reasonText(result.emailStatus)}. {candidate.name} has not heard from you yet.</p>
            <p>Share the personal link below yourself, or fix the setup and send again.</p>
          </Outcome>
        ) : (
          <Outcome tone="ok" title="Booking link ready">
            <p>{candidate.name} moved to 1st Interview Invited. No email was sent, as you chose. Send them the link below.</p>
          </Outcome>
        )}
        {result.bookingLink && <LinkBox link={result.bookingLink} />}
      </>
    );
    footer = (
      <>
        {!queued && (result.sent || noLink) && (
          <button type="button" className={btnOutline + " !h-11 px-5"} disabled={invite.isPending} onClick={() => invite.mutate(r.email.ok)}>
            {invite.isPending ? <Loader2 aria-hidden className="h-4 w-4 animate-spin" /> : <RefreshCw aria-hidden className="h-4 w-4" />}Try sending again
          </button>
        )}
        <button type="button" className={btnPrimary} onClick={() => close(false)}>Done</button>
      </>
    );
  } else {
    body = (
      <>
        <section aria-label="What will happen">
          <h3 className="mb-1 text-[13px] font-medium text-[var(--lp-muted)]">What will happen</h3>
          <dl className="rounded-[3px] border border-[var(--lp-line)] bg-[var(--lp-card)] px-4 text-[14px]">
            <div className="grid grid-cols-[6rem_1fr] gap-3 border-b border-[var(--lp-line)] py-3"><dt className="text-[var(--lp-muted)]">Stage</dt><dd><StagePill status="interview_1_sent" /></dd></div>
            <div className="grid grid-cols-[6rem_1fr] gap-3 py-3"><dt className="text-[var(--lp-muted)]">Booking link</dt><dd>{again ? "A new personal link, valid for 14 days. The previous link stops working." : "A personal link to pick a time, valid for 14 days."}</dd></div>
          </dl>
        </section>

        <Checklist onRecheck={r.recheck} rechecking={r.rechecking} warn={r.senderDown ? "The background sender is not running, so email will wait in the queue until it starts." : r.emailWarning ? "Gmail reported a problem recently. If this email does not arrive, reconnect Gmail." : null}>
          <Requirement loading={r.loading} ok={r.booking.ok} title="A calendar to book into" detail={r.booking.detail} onLeave={() => close(false)} />
          <Requirement loading={r.loading} ok={r.email.ok} title="Gmail to send the email" detail={r.email.detail} onLeave={() => close(false)} />
        </Checklist>

        <Choice
          legend="How should the candidate get the link?" name={`invite-${candidate.id}`} value={effective}
          onChange={(v) => setChoice(v as "email" | "link")} cols="grid-cols-1 sm:grid-cols-2" disabled={!ready}
          options={[
            ...(r.email.ok ? [{ value: "email", name: "Email it for me", hint: "Sent from your Gmail" }] : []),
            { value: "link", name: "I will send the link myself", hint: "No email from HireOS" },
          ]}
        />
        {!r.email.ok && !r.loading && <p className={`${hintCls} -mt-3`}>Emailing is unavailable until Gmail is connected.</p>}
        {r.failed && <p role="alert" className="text-[13px] text-[var(--lp-signal)]">We could not check your setup. Check your connection and press “Check again”.</p>}
      </>
    );
    footer = (
      <>
        <button type="button" className={btnQuiet} onClick={() => close(false)} disabled={invite.isPending}>Cancel</button>
        <button type="button" className={btnPrimary} disabled={!ready || invite.isPending} onClick={() => invite.mutate(effective === "email")}>
          {invite.isPending ? (<><Loader2 aria-hidden className="h-4 w-4 animate-spin" />Working…</>) : !r.booking.ok && !r.loading ? "Connect a calendar first" : effective === "email" ? (again ? "Send the invitation again" : "Send invitation") : "Create booking link"}
        </button>
      </>
    );
  }
  return { busy: invite.isPending, body, footer, started: !!result };
}

/* ------------------------------------------------------------------ talent pool / reject / reopen */

const DECISION = {
  "talent-pool": {
    title: "Move to talent pool", intro: "Keep this person on file for future roles.", stage: "talent_pool", path: "talent-pool", confirm: "Move to talent pool", done: "Moved to the talent pool",
    effect: "They leave the screening list and are kept for later. They can be reopened by a director or above.", emailLabel: "Email them a polite note",
  },
  reject: {
    title: "Reject candidate", intro: "Close this application and let them know.", stage: "rejected", path: "reject", confirm: "Reject candidate", done: "Candidate rejected",
    effect: "Their application is closed and recorded in the audit log. A director or above can reopen it.", emailLabel: "Email them the rejection",
  },
  reopen: {
    title: "Reopen candidate", intro: "Put this person back in the screening list.", stage: "application_submitted", path: "reopen", confirm: "Reopen candidate", done: "Candidate reopened",
    effect: "They return to Application Submitted. No email is sent.", emailLabel: "",
  },
} as const;

function DecisionDialog({ action, candidate, open, onOpenChange }: { action: "talent-pool" | "reject" | "reopen"; candidate: ActionCandidate; open: boolean; onOpenChange: (o: boolean) => void }) {
  const d = DECISION[action];
  const { toast } = useToast();
  const wantsEmail = action !== "reopen";
  const r = useReadiness(open && wantsEmail);
  const [choice, setChoice] = useState<"email" | "none">("email");
  const [result, setResult] = useState<null | { emailStatus?: string; asked: boolean }>(null);
  const effective = wantsEmail && r.email.ok ? choice : "none";

  const run = useMutation({
    mutationFn: (sendEmail: boolean) => apiJson<{ emailStatus?: string }>("POST", `/api/candidates/${candidate.id}/${d.path}`, { sendEmail }),
    onSuccess: (res, sendEmail) => {
      refreshCandidates(candidate.id);
      queryClient.invalidateQueries({ predicate: (q) => typeof q.queryKey[0] === "string" && (q.queryKey[0] as string).startsWith("/api/analytics") });
      if (!sendEmail || res.emailStatus === "queued" || res.emailStatus === "not_requested") { toast({ title: d.done, description: `${candidate.name}.${res.emailStatus === "queued" ? " An email is on its way." : ""}` }); close(false); }
      else setResult({ emailStatus: res.emailStatus, asked: true });
    },
    onError: (e) => toast({ title: "That did not work", description: errMsg(e), variant: "destructive" }),
  });
  const close = (o: boolean) => { if (!o) { setResult(null); setChoice("email"); } onOpenChange(o); };

  const body = result ? (
    <Outcome tone="warn" title={`${d.done}, but no email went out`}>
      <p>We could not send the email because {reasonText(result.emailStatus)}. {candidate.name} has not been told.</p>
      <p>You can contact them yourself{candidate.email ? ` at ${candidate.email}` : ""}.</p>
    </Outcome>
  ) : (
    <>
      <section aria-label="What will happen">
        <h3 className="mb-1 text-[13px] font-medium text-[var(--lp-muted)]">What will happen</h3>
        <dl className="rounded-[3px] border border-[var(--lp-line)] bg-[var(--lp-card)] px-4 text-[14px]">
          <div className="grid grid-cols-[6rem_1fr] gap-3 border-b border-[var(--lp-line)] py-3"><dt className="text-[var(--lp-muted)]">Stage</dt><dd><StagePill status={d.stage} /></dd></div>
          <div className="grid grid-cols-[6rem_1fr] gap-3 py-3"><dt className="text-[var(--lp-muted)]">Effect</dt><dd>{d.effect}</dd></div>
        </dl>
      </section>
      {wantsEmail && r.failed && <p role="alert" className="text-[13px] text-[var(--lp-signal)]">We could not check your email setup, so emailing the candidate is switched off for now. The decision itself will still be saved. Press “Check again” and retry if you want to email them.</p>}
      {wantsEmail && (
        <>
          <Checklist onRecheck={r.recheck} rechecking={r.rechecking} warn={r.senderDown ? "The background sender is not running, so email will wait in the queue until it starts." : r.emailWarning ? "Gmail reported a problem recently. If this email does not arrive, reconnect Gmail." : null}>
            <Requirement loading={r.loading} ok={r.email.ok} title="Gmail to send the email" detail={r.email.ok ? r.email.detail : `${r.email.detail} Without it, the decision is saved but the candidate is not emailed.`} onLeave={() => close(false)} />
          </Checklist>
          <Choice
            legend="Tell the candidate?" name={`decision-${candidate.id}`} value={effective} onChange={(v) => setChoice(v as "email" | "none")} cols="grid-cols-1 sm:grid-cols-2"
            options={[...(r.email.ok ? [{ value: "email", name: d.emailLabel, hint: "Sent from your Gmail" }] : []), { value: "none", name: "Do not email", hint: "Record the decision only" }]}
          />
        </>
      )}
    </>
  );

  return (
    <Shell open={open} onOpenChange={close} title={d.title} intro={d.intro} candidate={candidate} busy={run.isPending}
      footer={result ? <button type="button" className={btnPrimary} onClick={() => close(false)}>Done</button> : (
        <>
          <button type="button" className={btnQuiet} onClick={() => close(false)} disabled={run.isPending}>Cancel</button>
          <button type="button" className={action === "reject" ? btnDanger : btnPrimary} disabled={run.isPending || (wantsEmail && r.loading)} onClick={() => run.mutate(effective === "email")}>
            {run.isPending ? (<><Loader2 aria-hidden className="h-4 w-4 animate-spin" />Working…</>) : d.confirm}
          </button>
        </>
      )}>
      {body}
    </Shell>
  );
}

/* ------------------------------------------------------------------ schedule interview */

interface Member { userId: string; fullName: string; status: string }
const ME = "__me";

function useSchedulePanel(candidate: ActionCandidate, open: boolean, onOpenChange: (o: boolean) => void, r: Readiness) {
  const { toast } = useToast();
  const [type, setType] = useState("video");
  const [when, setWhen] = useState("");
  const [interviewer, setInterviewer] = useState(ME);
  const [videoUrl, setVideoUrl] = useState("");
  const [notes, setNotes] = useState("");
  const [tell, setTell] = useState<"email" | "none">("email");
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<null | { emailed: boolean }>(null);
  const { data: members } = useQuery<Member[]>({ queryKey: ["/api/team/members"], enabled: open });
  // a confirmation needs a time to confirm and the sender's own Gmail
  const canEmail = !!when && r.email.ok;
  const notify = canEmail && tell === "email";

  const create = useMutation({
    mutationFn: () => {
      const link = videoUrl.trim();
      if (link && !/^https:\/\//i.test(link)) throw new Error("The video link must start with https://");
      const at = when ? new Date(when) : null;
      if (at && Number.isNaN(at.getTime())) throw new Error("That date is not valid");
      return apiJson<{ emailStatus?: string }>("POST", "/api/interviews", {
        candidateId: candidate.id, type,
        ...(at ? { scheduledAt: at.toISOString() } : {}),
        ...(interviewer !== ME ? { interviewerId: interviewer } : {}),
        ...(link ? { videoUrl: link } : {}), ...(notes.trim() ? { notes: notes.trim() } : {}),
        ...(notify && at ? { notifyCandidate: true, timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone } : {}),
      });
    },
    onSuccess: (res) => {
      queryClient.invalidateQueries({ predicate: (q) => typeof q.queryKey[0] === "string" && ((q.queryKey[0] as string).startsWith("/api/interviews") || (q.queryKey[0] as string).startsWith("/api/analytics")) });
      refreshCandidates(candidate.id);
      if (res?.emailStatus === "queued") setSaved({ emailed: true });
      else { toast({ title: "Interview saved", description: `${candidate.name}: ${when ? "scheduled" : "created, waiting for a time"}. They were not emailed.` }); onOpenChange(false); }
    },
    onError: (e) => setError(errMsg(e)),
  });
  const people = (Array.isArray(members) ? members : []).filter((m) => m.status === "active");

  if (saved) {
    return {
      busy: false, started: true,
      body: (
        <Outcome tone="ok" title="Interview saved, confirmation queued">
          <p>{candidate.name} is scheduled. A confirmation with the time{videoUrl.trim() ? " and the call link" : ""} is on its way from your Gmail. HireOS hands it to Gmail but cannot see whether it reaches their inbox. The Emails tab on their profile shows its status.</p>
        </Outcome>
      ),
      footer: <button type="button" className={btnPrimary} onClick={() => onOpenChange(false)}>Done</button>,
    };
  }

  const body = (
    <>
      <Choice legend="Interview type" name={`iv-type-${candidate.id}`} value={type} onChange={setType} cols="grid-cols-3" options={[{ value: "phone", name: "Phone" }, { value: "video", name: "Video" }, { value: "onsite", name: "On site" }]} />
      <div className="grid gap-5 sm:grid-cols-2">
        <div>
          <label htmlFor="iv-when" className={labelCls}>Date and time <span className="font-normal text-[var(--lp-muted)]">(optional)</span></label>
          <Input id="iv-when" type="datetime-local" min={new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16)} className={field} value={when} onChange={(e) => setWhen(e.target.value)} />
          <p className={hintCls}>Entered in your time zone ({Intl.DateTimeFormat().resolvedOptions().timeZone}).</p>
        </div>
        <div>
          <label htmlFor="iv-who" className={labelCls}>Interviewer</label>
          <select id="iv-who" value={interviewer} onChange={(e) => setInterviewer(e.target.value)} className={`${field} lp-focus`}>
            <option value={ME}>Me</option>
            {people.map((m) => <option key={m.userId} value={m.userId}>{m.fullName}</option>)}
          </select>
        </div>
      </div>
      <div>
        <label htmlFor="iv-url" className={labelCls}>Video call link <span className="font-normal text-[var(--lp-muted)]">(optional)</span></label>
        <Input id="iv-url" type="url" className={field} placeholder="https://" value={videoUrl} onChange={(e) => setVideoUrl(e.target.value)} />
        <p className={hintCls}>If you email a confirmation, this link is included in it.</p>
      </div>
      <div>
        <label htmlFor="iv-notes" className={labelCls}>Notes <span className="font-normal text-[var(--lp-muted)]">(optional)</span></label>
        <Textarea id="iv-notes" maxLength={20000} className={`${field} h-auto min-h-[84px] py-2.5 leading-relaxed`} value={notes} onChange={(e) => setNotes(e.target.value)} />
        <p className={hintCls}>Only the interviewer and managers can read these.</p>
      </div>

      <Checklist onRecheck={r.recheck} rechecking={r.rechecking} warn={r.senderDown ? "The background sender is not running, so email will wait in the queue until it starts." : r.emailWarning ? "Gmail reported a problem recently. If this email does not arrive, reconnect Gmail." : null}>
        <Requirement loading={r.loading} ok={r.email.ok} title="Gmail to send the confirmation" detail={r.email.ok ? r.email.detail : `${r.email.detail} Without it the interview can still be saved, but the candidate is not told.`} onLeave={() => onOpenChange(false)} />
      </Checklist>
      <Choice
        legend="Tell the candidate?" name={`iv-tell-${candidate.id}`} value={notify ? "email" : "none"} onChange={(v) => setTell(v as "email" | "none")} cols="grid-cols-1 sm:grid-cols-2" disabled={!canEmail}
        options={[{ value: "email", name: "Email a confirmation", hint: when ? "Time and call link, from your Gmail" : "Pick a date and time first" }, { value: "none", name: "Do not email", hint: "Record the interview only" }]}
      />
      {!notify && when && <p className={`${hintCls} -mt-3`}>The candidate will not hear about this interview from HireOS.</p>}
      {error && <p role="alert" className="text-[13px] text-[var(--lp-signal)]">{error}</p>}
    </>
  );
  const footer = (
    <>
      <button type="button" className={btnQuiet} onClick={() => onOpenChange(false)} disabled={create.isPending}>Cancel</button>
      <button type="button" className={btnPrimary} disabled={create.isPending || r.loading} onClick={() => { setError(null); create.mutate(); }}>
        {create.isPending ? (<><Loader2 aria-hidden className="h-4 w-4 animate-spin" />Saving…</>) : notify ? "Save and email confirmation" : "Save interview"}
      </button>
    </>
  );
  return { busy: create.isPending, body, footer, started: false };
}

/* ------------------------------------------------------------------ one "Interview" window: the candidate picks, or you set the time */

function InterviewDialog({ candidate, open, onOpenChange }: { candidate: ActionCandidate; open: boolean; onOpenChange: (o: boolean) => void }) {
  const r = useReadiness(open);
  const canPick = canPickTime(candidate.status);
  const [mode, setMode] = useState<"pick" | "set">(canPick ? "pick" : "set");
  const invite = useInvitePanel(candidate, open, onOpenChange, r);
  const set = useSchedulePanel(candidate, open, onOpenChange, r);
  const panel = mode === "pick" && canPick ? invite : set;
  const again = candidate.status === "interview_1_sent";
  const started = mode === "pick" ? invite.started : set.started;
  const chooser = !started && (
    <Choice
      legend="How should the time be set?" name={`iv-mode-${candidate.id}`} value={canPick ? mode : "set"} onChange={(v) => setMode(v as "pick" | "set")} cols="grid-cols-1 sm:grid-cols-2" disabled={invite.busy || set.busy}
      options={[
        ...(canPick ? [{ value: "pick", name: again ? "Let them choose again" : "Let the candidate choose", hint: "They get a link to your calendar and book a slot" }] : []),
        { value: "set", name: "I will set the time", hint: "You enter it and can email a confirmation" },
      ]}
    />
  );
  return (
    <Shell open={open} onOpenChange={onOpenChange} title="Interview" intro={mode === "pick" && canPick ? "The candidate picks a time from your calendar. Nothing changes until you confirm." : "Enter the details yourself. The candidate is only emailed if you choose to."} candidate={candidate} busy={invite.busy || set.busy} footer={panel.footer}>
      {chooser}
      {panel.body}
    </Shell>
  );
}

/* ------------------------------------------------------------------ host */

export function CandidateActionDialog({ action, candidate, onClose }: { action: CandidateAction; candidate: ActionCandidate; onClose: () => void }) {
  const set = (o: boolean) => { if (!o) onClose(); };
  if (action === "interview" || action === "invite" || action === "schedule") return <InterviewDialog candidate={candidate} open onOpenChange={set} />;
  return <DecisionDialog action={action} candidate={candidate} open onOpenChange={set} />;
}

/** One place that owns "which action window is open", so lists and the detail window share the same windows. */
export function useActionHost() {
  const [st, setSt] = useState<null | { action: CandidateAction; candidate: ActionCandidate }>(null);
  return {
    start: (action: CandidateAction, candidate: ActionCandidate) => setSt({ action, candidate }),
    host: st ? <CandidateActionDialog key={st.candidate.id + st.action} action={st.action} candidate={st.candidate} onClose={() => setSt(null)} /> : null,
  };
}
