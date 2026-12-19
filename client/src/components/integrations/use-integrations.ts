import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiJson, ApiError } from "@/lib/api";
import { useAuth } from "@/hooks/use-auth";
import { useToast } from "@/hooks/use-toast";
import type { Def } from "./catalog";

export interface Integration {
  id: string; provider: string; personal: boolean; userId: string | null; displayName: string | null; status: "connected" | "disconnected" | "error";
  isEnabled: boolean; config: Record<string, any>; bookingSlug: string | null; lastSyncedAt: string | null; lastError: string | null;
}
export interface WorkerStatus { alive: boolean; lastSeen: string | null; waitingMessages: number; failedMessages: number; oldestWaitingMinutes: number | null; overdueWorkflowRuns: number }

export const errText = (e: unknown) => (e instanceof ApiError ? (e.code === "mfa_required" ? "Finish the second sign-in step first, then try again." : e.message) : "Something went wrong. Please try again.");

const GOOGLE_OK: Record<string, string> = { google_calendar_connected: "Google Calendar connected.", gmail_connected: "Gmail connected.", sheets_connected: "Google Sheets connected." };
const GOOGLE_BAD = "Google did not finish connecting. Please try again.";
const GOOGLE_ERRORS: Record<string, string> = { invalid_state: "That connection attempt expired. Please try again.", oauth_cancelled: "You cancelled the Google connection.", no_refresh_token: "Google did not give lasting access. Remove HireOS in your Google account's third-party access list, then connect again.", oauth_failed: GOOGLE_BAD };

export type State = "none" | "on" | "paused" | "error";
export const stateOf = (i?: Integration): State => !i || i.status === "disconnected" ? "none" : i.status === "error" ? "error" : i.isEnabled ? "on" : "paused";
export const STATE_LABEL: Record<State, string> = { none: "Not connected", on: "Connected", paused: "Paused", error: "Needs attention" };

/** Everything the page needs to read and change integrations. Secrets only ever go up to the server; none come back. */
export function useIntegrations() {
  const { user } = useAuth();
  const { toast } = useToast();
  const qc = useQueryClient();
  const canManage = ["admin", "ceo", "coo"].includes(user?.role ?? "");
  const list = useQuery<Integration[]>({ queryKey: ["/api/integrations"], staleTime: 0, refetchOnMount: "always" });
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);

  // Google sends people back here with the result in the address: show it once, then clean the address
  useEffect(() => {
    const search = window.location.search;
    const q = new URLSearchParams(search);
    for (const [k, v] of Array.from(q.entries())) {
      if (k === "error") setNotice({ ok: false, text: Object.hasOwn(GOOGLE_ERRORS, v) ? GOOGLE_ERRORS[v] : GOOGLE_BAD });
      else if (Object.hasOwn(GOOGLE_OK, k) && v === "true") setNotice({ ok: true, text: GOOGLE_OK[k] });
    }
    if (search) window.history.replaceState(null, "", window.location.pathname);
  }, []);

  const items = list.data ?? [];
  const find = (d: Def) => (d.provider ? items.find((i) => i.provider === d.provider && (d.scope === "person" ? i.personal && i.userId === user?.id : !i.personal)) : undefined);
  const refresh = () => { qc.invalidateQueries({ queryKey: ["/api/integrations"] }); qc.invalidateQueries({ queryKey: ["/api/system/worker"] }); };
  const fail = (title: string) => (e: unknown) => toast({ title, description: errText(e), variant: "destructive" });

  const google = useMutation({
    mutationFn: async (kind: "google" | "gmail" | "sheets") => {
      const { authUrl } = await apiJson<{ authUrl: string }>("POST", `/api/calendar/${kind}/connect`, {});
      const u = new URL(authUrl);
      if (u.protocol !== "https:" || u.host !== "accounts.google.com" || u.username || u.password) throw new Error("bad address");
      window.location.assign(u.toString());
    },
    onError: fail("Could not start the Google connection"),
  });
  const remove = useMutation({
    mutationFn: (id: string) => apiJson("DELETE", `/api/integrations/${id}`),
    onSuccess: () => { refresh(); toast({ title: "Disconnected" }); }, onError: fail("Could not disconnect"),
  });
  const toggle = useMutation({
    mutationFn: (v: { id: string; isEnabled: boolean }) => apiJson("PATCH", `/api/integrations/${v.id}`, { isEnabled: v.isEnabled }),
    onSuccess: refresh, onError: fail("Could not change that"),
  });
  const rotateSlug = useMutation({
    mutationFn: (id: string) => apiJson("POST", `/api/integrations/${id}/rotate-booking-slug`, {}),
    onSuccess: () => { refresh(); toast({ title: "New booking link created", description: "The old link no longer works." }); }, onError: fail("Could not create a new link"),
  });
  const testSlack = useMutation({
    mutationFn: (id: string) => apiJson("POST", `/api/connectors/${id}/test`, {}),
    onSuccess: () => toast({ title: "Test message sent to Slack" }), onError: fail("Slack test failed"),
  });
  const calendly = useMutation({
    mutationFn: (token: string) => apiJson("POST", "/api/calendar/calendly/connect", { token }),
    onSuccess: () => { refresh(); toast({ title: "Calendly connected" }); }, onError: fail("Could not connect Calendly"),
  });
  // a workspace service: create the (non-secret) settings record if needed, then store the secret
  const saveService = useMutation({
    mutationFn: async (v: { p: "slack" | "openrouter" | "ghl" | "airtable"; secret: string; cfg: Record<string, string>; existing?: Integration }) => {
      const config: Record<string, string> = {};
      if (v.p === "openrouter" && v.cfg.model.trim()) config.model = v.cfg.model.trim();
      if (v.p === "airtable") { if (v.cfg.baseId.trim()) config.baseId = v.cfg.baseId.trim(); if (v.cfg.tableName.trim()) config.tableName = v.cfg.tableName.trim(); }
      // a field left blank is cleared, not kept: drop the old values this form owns, keep everything else
      const { model: _m, baseId: _b, tableName: _t, ...rest } = (v.existing?.config ?? {}) as Record<string, any>;
      const id = v.existing ? (await apiJson("PATCH", `/api/integrations/${v.existing.id}`, { config: { ...rest, ...config } }), v.existing.id)
        : (await apiJson<{ id: string }>("POST", "/api/integrations", { provider: v.p, personal: false, config })).id;
      const name = v.p === "slack" ? "webhookUrl" : "apiKey";
      if (v.secret.trim()) await apiJson("PUT", `/api/integrations/${id}/secrets`, { secrets: { [name]: v.secret.trim() } });
    },
    // refresh either way: a record may have been created before the secret step failed, and a retry must find it
    onSuccess: () => toast({ title: "Saved" }), onError: fail("Could not save"), onSettled: refresh,
  });

  return { user, canManage, list, items, find, notice, dismissNotice: () => setNotice(null), refresh, google, remove, toggle, rotateSlug, testSlack, calendly, saveService, toast };
}
