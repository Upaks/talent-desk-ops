import { useMutation } from "@tanstack/react-query";
import { apiJson, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";

/** Plain-language outcome of "did the email go out?" for the staff member. */
export function emailNote(status: string | undefined, name: string): string {
  switch (status) {
    case "queued": return ` An email to ${name} is on its way.`;
    case "gmail_not_connected": return " No email was sent because your Gmail is not connected (Integrations).";
    case "no_booking_link": return " No email was sent because you have no connected calendar for booking (Integrations).";
    case "sender_not_allowed": return " No email was sent because your role cannot send email.";
    case "not_requested": case undefined: return "";
    default: return " The email could not be queued.";
  }
}

export const refreshCandidates = (id?: string) => {
  queryClient.invalidateQueries({ predicate: (q) => typeof q.queryKey[0] === "string" && (q.queryKey[0] as string).startsWith("/api/candidates") });
  if (id) queryClient.invalidateQueries({ queryKey: [`/api/candidates/${id}`] });
};

export type CandidateAction = "invite" | "talent-pool" | "reject" | "reopen";
const PATHS: Record<CandidateAction, string> = { invite: "invite-to-interview", "talent-pool": "talent-pool", reject: "reject", reopen: "reopen" };
const TITLES: Record<CandidateAction, string> = { invite: "Interview invitation", "talent-pool": "Added to talent pool", reject: "Candidate rejected", reopen: "Candidate reopened" };

/** Invite / talent pool / reject / reopen for one candidate. The booking link (shown once) is passed to onLink. */
export function useCandidateAction(onDone?: (v: { id: string; action: CandidateAction }) => void, onLink?: (link: string) => void) {
  const { toast } = useToast();
  return useMutation({
    mutationFn: async (v: { id: string; name: string; action: CandidateAction; sendEmail?: boolean }) => ({
      v, res: await apiJson("POST", `/api/candidates/${v.id}/${PATHS[v.action]}`, { sendEmail: v.sendEmail ?? true }),
    }),
    onSuccess: ({ v, res }) => {
      refreshCandidates(v.id);
      toast({ title: TITLES[v.action], description: `${v.name}.${emailNote(res.emailStatus, v.name)}` });
      if (res.bookingLink && res.emailStatus !== "queued") onLink?.(res.bookingLink);
      onDone?.(v);
    },
    onError: (e: Error) => toast({ title: "That did not work", description: e.message, variant: "destructive" }),
  });
}
