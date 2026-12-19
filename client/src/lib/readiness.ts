import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/hooks/use-auth";

interface IntegrationView { id: string; provider: string; personal: boolean; userId: string | null; status: string; isEnabled: boolean; lastError?: string | null; lastErrorAt?: string | null; config?: { email?: string } | null }

export interface Check { ok: boolean; detail: string }

/**
 * Before an action that sends email or builds a booking link, find out whether this person's setup can do it.
 * Reads what the Integrations page already shows; nothing is changed. The server stays the final judge.
 */
export function useReadiness(enabled: boolean) {
  const { user } = useAuth();
  const manager = ["admin", "ceo", "coo"].includes(user?.role ?? "");
  const integrations = useQuery<IntegrationView[]>({ queryKey: ["/api/integrations"], enabled, staleTime: 0, refetchOnMount: "always", refetchOnWindowFocus: true });
  // the background sender (who actually delivers queued email) can be checked by admin, ceo and coo
  const worker = useQuery<{ alive: boolean }>({ queryKey: ["/api/system/worker"], enabled: enabled && manager, staleTime: 0, refetchOnMount: "always", retry: false });

  const mine = (integrations.data ?? []).filter((i) => i.personal && i.userId === user?.id && i.isEnabled && i.status === "connected");
  // the server also needs the sender address to be known, so a connection without one does not count
  const gmail = mine.find((i) => i.provider === "gmail" && !!i.config?.email);
  const calendar = mine.find((i) => i.provider === "google-calendar") ?? mine.find((i) => i.provider === "calendly");
  const recentGmailProblem = !!gmail?.lastErrorAt && Date.now() - new Date(gmail.lastErrorAt).getTime() < 24 * 3600_000;

  const email: Check = gmail
    ? { ok: true, detail: recentGmailProblem ? "Connected, but Gmail reported a problem in the last day. Reconnect it if emails do not arrive." : `Connected. Emails are sent from ${gmail.config?.email}.` }
    : { ok: false, detail: "Connect your Gmail so HireOS can send from your address." };
  const booking: Check = calendar
    ? { ok: true, detail: calendar.provider === "google-calendar" ? "Google Calendar is connected. Candidates book from your free times." : "Calendly is connected. Candidates book through it." }
    : { ok: false, detail: "Connect Google Calendar or Calendly so the candidate has times to choose from." };

  return {
    loading: enabled && integrations.isLoading,
    failed: integrations.isError,
    email, booking,
    emailWarning: recentGmailProblem,
    senderDown: worker.data ? !worker.data.alive : false,
    recheck: () => { void integrations.refetch(); if (manager) void worker.refetch(); },
    rechecking: integrations.isFetching,
  };
}
