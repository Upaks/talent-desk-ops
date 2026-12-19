import { sql } from "drizzle-orm";
import { withWorker } from "../tenant/tenant";
import type { Keyring } from "../secrets/keyring";
import { readSecrets } from "../secrets/store";
import { isSlackWebhookUrl } from "../security/url-guard";
import { outboundJson } from "./outbound";

export type SlackEvent = "interview_scheduled" | "offer_accepted" | "offer_sent" | "offer_declined" | "job_posted" | "new_application";
export const SLACK_EVENTS: readonly SlackEvent[] = ["interview_scheduled", "offer_accepted", "offer_sent", "offer_declined", "job_posted", "new_application"];
export interface SlackSender { send(webhookUrl: string, text: string): Promise<void> }

export const realSlackSender: SlackSender = {
  async send(webhookUrl, text) {
    if (!isSlackWebhookUrl(webhookUrl)) throw new Error("not a Slack webhook");
    await outboundJson(webhookUrl, { method: "POST", hosts: ["hooks.slack.com"], body: { text, unfurl_links: false, unfurl_media: false, mrkdwn: false }, maxBytes: 10_000 });
  },
};

/** Names and titles come from applicants: neutralise Slack's control characters so nobody can ping @channel or inject links. */
export const slackSafe = (s: unknown, max = 120) => String(s ?? "").replace(/[\r\n]+/g, " ").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").slice(0, max);

export function slackText(event: SlackEvent, d: { candidate?: string; job?: string; when?: string }): string {
  const who = slackSafe(d.candidate || "A candidate"), job = d.job ? ` for ${slackSafe(d.job)}` : "";
  switch (event) {
    case "interview_scheduled": return `Interview scheduled: ${who}${job}${d.when ? ` on ${slackSafe(d.when, 40)}` : ""}`;
    case "offer_sent": return `Offer sent to ${who}${job}`;
    case "offer_accepted": return `Offer accepted by ${who}${job}`;
    case "offer_declined": return `Offer declined by ${who}${job}`;
    case "job_posted": return `New job posted: ${slackSafe(d.job || "a job")}`;
    case "new_application": return `New application: ${who}${job}`;
  }
}

/** A free-text message from a workflow step (throws if Slack is connected but the send fails). No event gating: it goes out whenever Slack is connected and enabled. The text is neutralised like every Slack text. */
export async function notifySlackText(accountId: string, text: string, deps: { keyring: Keyring; sender: SlackSender }): Promise<boolean> {
  const target = await withWorker(accountId, async (tx) => {
    const row = (await tx.execute(sql`select id from app.integrations where account_id = ${accountId}::uuid and provider = 'slack' and user_id is null and is_enabled and status = 'connected'`)).rows[0] as { id: string } | undefined;
    return row ? ((await readSecrets(tx, deps.keyring, row.id))?.webhookUrl ?? null) : null;
  });
  if (!target) return false; // Slack is not set up: nothing to do
  await deps.sender.send(target, slackSafe(text, 400)); // a failure here throws, so the queue retries
  return true;
}

/** Fire-and-forget workspace notification. Never throws; does nothing unless Slack is connected and this event is switched on. */
export async function notifySlack(accountId: string, event: SlackEvent, data: { candidate?: string; job?: string; when?: string }, deps: { keyring: Keyring; sender: SlackSender }): Promise<boolean> {
  try {
    const target = await withWorker(accountId, async (tx) => {
      const row = (await tx.execute(sql`select id, config from app.integrations where account_id = ${accountId}::uuid and provider = 'slack' and user_id is null and is_enabled and status = 'connected'`)).rows[0] as { id: string; config: any } | undefined;
      if (!row || !Array.isArray(row.config?.events) || !row.config.events.includes(event)) return null;
      const url = (await readSecrets(tx, deps.keyring, row.id))?.webhookUrl;
      return url ? url : null;
    });
    if (!target) return false;
    await deps.sender.send(target, slackText(event, data)); // network call outside any database transaction
    return true;
  } catch (e) { console.error("slack notification failed:", (e as { name?: string })?.name ?? "error"); return false; }
}
