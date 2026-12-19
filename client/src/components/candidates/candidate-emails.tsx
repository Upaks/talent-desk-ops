import { format } from "date-fns";
import { AlertTriangle, CheckCircle2, Clock, Loader2, MinusCircle } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { btnOutline, hintCls } from "@/components/jobs/jobs-ui";

export interface EmailRow { id: string; template: string; status: "waiting" | "sent" | "not_sent" | "failed"; createdAt: string; note: string | null }

const NAME: Record<string, string> = {
  interview_invitation: "Interview invitation", interview_confirmation: "Interview confirmation", rejection: "Rejection note",
  talent_pool: "Talent pool note", offer: "Offer", welcome: "Welcome", assessment: "Assessment", onboarding: "Onboarding",
};
const STATUS = {
  waiting: { label: "Waiting to be sent", icon: Clock, cls: "text-[var(--lp-amber)]", help: "Queued. The background sender delivers it within a minute or so." },
  sent: { label: "Sent to Gmail", icon: CheckCircle2, cls: "text-[var(--lp-green)]", help: "Gmail accepted it. Whether it reaches their inbox is not visible to HireOS." },
  not_sent: { label: "Not sent", icon: MinusCircle, cls: "text-[var(--lp-muted)]", help: "" },
  failed: { label: "Failed", icon: AlertTriangle, cls: "text-[var(--lp-signal)]", help: "Gmail did not take it. Check that Gmail is connected under Integrations, then send it again." },
} as const;

/** Everything HireOS queued or sent to this candidate, newest first. Read-only; the list refreshes itself while something is still waiting. */
export default function CandidateEmails({ candidateId, onResend }: { candidateId: string; onResend?: () => void }) {
  const url = `/api/candidates/${candidateId}/emails`;
  const { data, isLoading, isError, error, refetch } = useQuery<EmailRow[]>({
    queryKey: [url], staleTime: 0, refetchOnMount: "always",
    refetchInterval: (q) => ((q.state.data as EmailRow[] | undefined)?.some((e) => e.status === "waiting") ? 10_000 : false),
  });
  if (isLoading) return <div className="flex justify-center py-10"><Loader2 aria-label="Loading" className="h-5 w-5 animate-spin text-[var(--lp-muted)]" /></div>;
  if (isError) return (
    <p role="alert" className="py-6 text-[14px] leading-relaxed text-[var(--lp-ink-2)]">
      The email history could not be loaded{(error as { status?: number } | null)?.status ? ` (error ${(error as { status?: number }).status})` : ""}. If HireOS was just updated, restart the app and open this tab again.{" "}
      <button type="button" className="lp-focus font-medium text-[var(--lp-green)] underline" onClick={() => void refetch()}>Try again</button>
    </p>
  );
  if (!data?.length) return <p className="py-6 text-[14px] text-[var(--lp-muted)]">HireOS has not emailed this candidate yet. Invitations, confirmations and decision notes will appear here.</p>;
  return (
    <div className="max-w-[720px]">
      <p className={`${hintCls} mb-3`}>What HireOS queued or sent to this candidate from your team's Gmail accounts.</p>
      <ul className="divide-y divide-[var(--lp-line)] rounded-[3px] border border-[var(--lp-line)] bg-[var(--lp-card)]">
        {data.map((e) => {
          const s = STATUS[e.status] ?? STATUS.not_sent; const Icon = s.icon;
          return (
            <li key={e.id} className="flex items-start gap-3 px-4 py-3">
              <Icon aria-hidden className={`mt-0.5 h-[18px] w-[18px] shrink-0 ${s.cls}`} />
              <div className="min-w-0 flex-1">
                <p className="text-[14px] font-medium text-[var(--lp-ink)]">{NAME[e.template] ?? "Email"}<span className="sr-only">, {s.label}</span></p>
                <p className="text-[13px] text-[var(--lp-muted)]"><span className={s.cls}>{s.label}</span> · {format(new Date(e.createdAt), "d MMM yyyy, HH:mm")}</p>
                {(e.note || s.help) && <p className="mt-0.5 text-[13px] leading-relaxed text-[var(--lp-muted)]">{e.note || s.help}</p>}
                {e.status === "failed" && e.template === "interview_invitation" && onResend && <button type="button" className={`${btnOutline} mt-2`} onClick={onResend}>Send the invitation again</button>}
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
