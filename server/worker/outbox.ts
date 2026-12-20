import { createHash } from "node:crypto";
import { sql } from "drizzle-orm";
import { z } from "zod";
import { withWorker, type Tx } from "../tenant/tenant";
import type { Keyring } from "../secrets/keyring";
import { googleAccessToken } from "../integrations/google-token";
import { notifySlack, notifySlackText, SLACK_EVENTS, type SlackEvent, type SlackSender } from "../integrations/slack";
import { composeRaw } from "../email/compose";
import { candidateHtml } from "../email/candidate";
import { DEFAULT_TEMPLATES, renderTemplate, type TemplateKey } from "../email/templates";
import { ProviderError, type GoogleApi } from "../v2/calendar-providers";

export interface OutboxDeps { keyring: Keyring; google: Pick<GoogleApi, "refresh" | "sendMail">; slack: SlackSender }
interface Row { id: string; account_id: string | null; type: "email" | "slack"; payload: unknown; attempts: number }

const BACKOFF_MIN = [1, 5, 30, 120, 360];
const MAX_ATTEMPTS = 5;

const emailPayload = z.object({
  template: z.enum(["rejection", "talent_pool", "interview_invitation", "interview_confirmation", "offer", "welcome", "assessment", "onboarding"]),
  candidateId: z.string().uuid(), senderUserId: z.string().uuid(), interviewId: z.string().uuid().optional(), timeZone: z.string().max(64).optional(), meetingLink: z.string().max(500).optional(),
  vars: z.object({ bookingLink: z.string().max(500).optional(), offerUrl: z.string().max(500).optional() }).strip().optional(),
}).strip();
const slackPayload = z.object({
  event: z.enum([...(SLACK_EVENTS as unknown as [SlackEvent, ...SlackEvent[]]), "workflow"]), text: z.string().max(400).optional(),
  candidateId: z.string().uuid().nullish(), jobId: z.string().uuid().nullish(), interviewId: z.string().uuid().nullish(),
}).strip();

/** What a send needs to be skipped for good (not retried), with the reason that is written to the log. */
class Skip extends Error {}
/** A failure that retrying cannot fix (for example the person disconnected Gmail). */
class Permanent extends Error {}
/** The sender's Google sign-in no longer works: give up on this email and mark Gmail as needing a reconnect. */
class Reconnect extends Permanent { constructor(m: string, readonly integrationId: string) { super(m); } }
/** The message may or may not have reached Google (crash, timeout): never sent twice, so it is not retried. */
class Unclear extends Permanent {}

/** Candidate names come from the public form. Only a short, plain name goes into an email sent from a staff member's address. */
export function safeName(n: string): string {
  const t = n.normalize("NFKC").replace(/https?:\/\/\S*|www\.\S*/gi, " ").replace(/[\u0000-\u001f\u007f<>@"\\]/g, " ").replace(/\s+/g, " ").trim().slice(0, 80);
  return t || "there";
}
/** Links must point at our own site. */
function ourLink(v: string | undefined): string {
  if (!v) return "";
  const origin = (process.env.APP_URL ?? "").replace(/\/+$/, "");
  if (!origin || !(v === origin || v.startsWith(origin + "/"))) throw new Permanent("link is not on our site");
  return v;
}

/** Put back rows that a crashed worker left "processing", then take a batch. Several workers could run this safely (SKIP LOCKED). */
export async function claimOutbox(limit = 10, accountIds?: string[]): Promise<Row[]> {
  return withWorker(null, async (tx) => {
    await tx.execute(sql`update app.outbox set status = case when attempts >= ${MAX_ATTEMPTS} then 'dead' else 'pending' end, locked_at = null
                          where status = 'processing' and locked_at < now() - interval '5 minutes'`);
    return (await tx.execute(sql`
      with c as (select id from app.outbox where status = 'pending' and run_after <= now() and (${accountIds ? JSON.stringify(accountIds) : null}::jsonb is null or account_id::text in (select jsonb_array_elements_text(${accountIds ? JSON.stringify(accountIds) : null}::jsonb))) order by run_after limit ${limit} for update skip locked)
      update app.outbox o set status = 'processing', locked_at = now(), attempts = o.attempts + 1 from c where o.id = c.id
      returning o.id::text, o.account_id::text, o.type, o.payload, o.attempts`)).rows as unknown as Row[];
  });
}

const finish = (id: string, ok: boolean, error: string | null, attempts: number) => withWorker(null, async (tx) => {
  if (ok) await tx.execute(sql`update app.outbox set status = 'processed', locked_at = null, last_error = ${error}::text, payload = payload - 'vars' where id = ${id}::bigint`);
  else if (error === null || attempts >= MAX_ATTEMPTS) await tx.execute(sql`update app.outbox set status = 'dead', locked_at = null, payload = payload - 'vars', last_error = left(coalesce(${error}::text, 'failed'), 200) where id = ${id}::bigint`);
  else await tx.execute(sql`update app.outbox set status = 'pending', locked_at = null, run_after = now() + make_interval(mins => ${BACKOFF_MIN[Math.min(attempts - 1, BACKOFF_MIN.length - 1)]}::int), last_error = left(${error}::text, 200) where id = ${id}::bigint`);
});

const STAGE_GUARD: Record<string, (status: string) => boolean> = {
  rejection: (s) => s === "rejected", talent_pool: (s) => s === "talent_pool", interview_invitation: (s) => s === "interview_1_sent",
  interview_confirmation: (s) => ["interview_1_scheduled", "interview_1_completed", "interview_2_scheduled", "interview_2_completed"].includes(s),
  offer: (s) => s === "offer_sent",
  welcome: () => true, assessment: () => true, onboarding: () => true,
};

/** An IANA time zone name the runtime knows, or undefined. */
function validZone(z: unknown): string | undefined {
  if (typeof z !== "string" || !z) return undefined;
  try { new Intl.DateTimeFormat("en-GB", { timeZone: z }); return z; } catch { return undefined; }
}

function when(date: Date, tz: unknown): string {
  const zone = typeof tz === "string" ? tz : "UTC";
  try { return new Intl.DateTimeFormat("en-GB", { timeZone: zone, dateStyle: "full", timeStyle: "short" }).format(date) + ` (${zone})`; }
  catch { return new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", dateStyle: "full", timeStyle: "short" }).format(date) + " (UTC)"; }
}

async function prepareEmail(tx: Tx, accountId: string, p: z.infer<typeof emailPayload>, d: OutboxDeps) {
  const cand = (await tx.execute(sql`select name, email::text as email, status, job_id, booking_code_hash from app.candidates
    where id = ${p.candidateId}::uuid and account_id = ${accountId}::uuid and deleted_at is null and anonymized_at is null`)).rows[0] as { name: string; email: string; status: string; job_id: string | null; booking_code_hash: string | null } | undefined;
  if (!cand) throw new Skip("candidate is gone");
  if (!STAGE_GUARD[p.template](cand.status)) throw new Skip("candidate moved on");
  if (!/^[^@\s<>",;]+@[^@\s<>",;]+$/.test(cand.email)) throw new Permanent("recipient address is not a single plain address");
  if (!(((await tx.execute(sql`select app.worker_sender_ok(${p.senderUserId}::uuid) as ok`)).rows[0] as { ok: boolean }).ok)) throw new Permanent("sender is no longer allowed to send");
  const bookingLink = ourLink(p.vars?.bookingLink), offerUrl = ourLink(p.vars?.offerUrl);
  if (p.template === "interview_invitation") {
    // a newer invitation replaced this link: sending the old one would give the candidate a dead link
    const u = new URL(bookingLink || "http://x"); // the code sits after # in new links and after ? in older ones
    const code = new URLSearchParams(u.hash.replace(/^#/, "")).get("code") ?? u.searchParams.get("code") ?? "";
    if (!cand.booking_code_hash || createHash("sha256").update(code).digest("hex") !== cand.booking_code_hash) throw new Skip("link was replaced");
  }
  const gm = (await tx.execute(sql`select id, config from app.integrations where account_id = ${accountId}::uuid and user_id = ${p.senderUserId}::uuid and provider = 'gmail' and is_enabled and status = 'connected'`)).rows[0] as { id: string; config: any } | undefined;
  if (!gm) throw new Permanent("sender has no connected Gmail");
  const fromAddress = typeof gm.config?.email === "string" ? gm.config.email : "";
  if (!/^[^@\s<>"]+@[^@\s<>"]+$/.test(fromAddress)) throw new Reconnect("sender address unknown", gm.id);
  const job = cand.job_id ? ((await tx.execute(sql`select title from app.jobs where id = ${cand.job_id}::uuid and account_id = ${accountId}::uuid`)).rows[0] as { title: string } | undefined) : undefined;
  const acct = (await tx.execute(sql`select name, email_sign_off from app.accounts where id = ${accountId}::uuid`)).rows[0] as { name: string; email_sign_off: string | null } | undefined;
  const company = acct?.name ?? "";
  // the workspace may sign its emails as itself (for example "The Acme hiring team"); otherwise the person who sends them
  const personName = ((await tx.execute(sql`select app.worker_person_name(${p.senderUserId}::uuid) as n`)).rows[0] as { n: string | null }).n ?? "";
  const senderName = (typeof acct?.email_sign_off === "string" ? acct.email_sign_off.replace(/[\x00-\x1f\x7f\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]+/g, " ").trim().slice(0, 80) : "") || personName;
  const tpl = (await tx.execute(sql`select subject, body from app.email_templates where account_id = ${accountId}::uuid and key = ${p.template}::text`)).rows[0] as { subject: string; body: string } | undefined;
  let interviewTime = "", meetingLink = "";
  if (p.interviewId) {
    const iv = (await tx.execute(sql`select scheduled_at from app.interviews where id = ${p.interviewId}::uuid and account_id = ${accountId}::uuid and candidate_id = ${p.candidateId}::uuid and status = 'scheduled'`)).rows[0] as { scheduled_at: string | Date | null } | undefined;
    // an interview that was cancelled or moved after queuing must not be confirmed
    if (!iv) throw new Skip("interview is no longer scheduled");
    // the link comes from the queued payload (copied when it was queued), never from the live interview row
    if (p.meetingLink && /^https:\/\/[^\s<>"\\\x00-\x1f\x7f]{1,500}$/i.test(p.meetingLink)) meetingLink = p.meetingLink;
    if (iv?.scheduled_at) {
      const cal = (await tx.execute(sql`select config->'availability'->>'timeZone' as tz from app.integrations where account_id = ${accountId}::uuid and user_id = ${p.senderUserId}::uuid
          and provider in ('google-calendar', 'calendly') and config->'availability'->>'timeZone' is not null order by provider = 'google-calendar' desc limit 1`)).rows[0] as { tz: string } | undefined;
      interviewTime = when(new Date(iv.scheduled_at), validZone(p.timeZone) ?? cal?.tz);
    }
  }
  const vars = { candidateName: safeName(cand.name), jobTitle: job?.title ?? "the position", companyName: company, senderName, interviewTime, bookingLink, offerUrl };
  // a template that needs a link must have one (an edited template may drop it; the defaults need it)
  const rendered = renderTemplate(tpl ?? DEFAULT_TEMPLATES[p.template as TemplateKey], vars);
  // the call link is added once, after the wording, unless the wording already contains it
  if (p.template === "interview_confirmation" && meetingLink && !rendered.text.includes(meetingLink)) rendered.text = (rendered.text.replace(/\s+$/, "") + `\n\nJoin the interview here:\n${meetingLink}`).slice(0, 20_000);
  if (p.template === "interview_invitation" && !vars.bookingLink) throw new Permanent("invitation without a booking link");
  if (p.template === "offer" && !vars.offerUrl) throw new Permanent("offer without a link");
  let token: string | null;
  try { token = await googleAccessToken(tx, { keyring: d.keyring, google: d.google }, gm.id); }
  catch (e) { if (e instanceof ProviderError && e.status && e.status >= 400 && e.status < 500 && e.status !== 429) throw new Reconnect("Google no longer accepts the saved sign-in", gm.id); throw e; }
  if (!token) throw new Reconnect("Gmail is not signed in", gm.id);
  // the HTML version only lays out the same words; if it ever fails the plain text still goes out
  let html: string | undefined;
  try { html = candidateHtml({ subject: rendered.subject, text: rendered.text, companyName: company, senderName, links: { bookingLink: vars.bookingLink || undefined, offerUrl: vars.offerUrl || undefined, meetingLink: meetingLink || undefined } }); }
  catch { html = undefined; }
  return { to: cand.email, fromAddress, fromName: senderName, subject: rendered.subject, text: rendered.text, html, token, integrationId: gm.id };
}

async function sendEmail(row: Row, d: OutboxDeps): Promise<void> {
  const accountId = row.account_id!;
  const p = emailPayload.parse(row.payload);
  if (p.template === "interview_confirmation" && p.interviewId) {
    const newer = await withWorker(accountId, async (tx) => (await tx.execute(sql`select 1 from app.outbox where account_id = ${accountId}::uuid and type = 'email' and id > ${row.id}::bigint
        and (status in ('pending', 'processing') or (status = 'processed' and last_error is null)) and payload->>'template' = 'interview_confirmation' and payload->>'interviewId' = ${p.interviewId}::text and payload->>'senderUserId' = ${p.senderUserId}::text limit 1`)).rows.length > 0);
    if (newer) throw new Skip("a newer confirmation replaced this one");
  }
  const flag = (id: string) => withWorker(accountId, (tx) => tx.execute(sql`select app.flag_integration_error(${id}::uuid, 'Google did not accept the email. Reconnect Gmail.')`)).catch(() => {});
  let prep;
  try { prep = await withWorker(accountId, (tx) => prepareEmail(tx, accountId, p, d)); }
  catch (e) { if (e instanceof Reconnect) await flag(e.integrationId); throw e; }
  // The log row is written BEFORE sending. If we crash after Google accepted the message, the retry finds it and does not send again.
  const prior = await withWorker(accountId, async (tx) => (await tx.execute(sql`select status from app.email_logs where account_id = ${accountId}::uuid and outbox_id = ${row.id}::bigint`)).rows as { status: string }[]);
  if (prior.some((x) => x.status === "sent")) return;
  if (prior.some((x) => x.status === "pending")) throw new Unclear("an earlier attempt may have been sent");
  const logId = await withWorker(accountId, async (tx) => ((await tx.execute(sql`insert into app.email_logs (account_id, recipient_email, subject, template, status, outbox_id)
    values (${accountId}::uuid, ${prep.to}::text, ${prep.subject}::text, ${p.template}::text, 'pending', ${row.id}::bigint) returning id::text as id`)).rows[0] as { id: string }).id);
  const setLog = (status: "sent" | "failed") => withWorker(accountId, (tx) => tx.execute(sql`update app.email_logs set status = ${status}::text, sent_at = ${status === "sent" ? new Date().toISOString() : null}::timestamptz where id = ${logId}::bigint and account_id = ${accountId}::uuid`));
  try {
    const raw = await composeRaw({ from: prep.fromAddress, fromName: prep.fromName, to: prep.to, subject: prep.subject, text: prep.text, html: prep.html });
    await d.google.sendMail(prep.token, raw); // network call outside any database transaction
  } catch (e) {
    const st = e instanceof ProviderError ? e.status : undefined;
    if (st === 429 || (st !== undefined && st >= 500)) { await setLog("failed").catch(() => {}); throw e; } // Google says it did not send: safe to try again later
    if (st === 401) { await flag(prep.integrationId); await setLog("failed").catch(() => {}); throw new Permanent("Google did not accept the email"); }
    if (st === 400 || st === 403) { await setLog("failed").catch(() => {}); throw new Permanent("Google refused the email"); }
    throw new Unclear("the send may or may not have gone through"); // timeout, network drop: never retried, so no double email
  }
  await setLog("sent").catch(() => console.error("[worker] email sent but could not be logged"));
}

async function sendSlack(row: Row, d: OutboxDeps) {
  const accountId = row.account_id!;
  const p = slackPayload.parse(row.payload);
  if (p.event === "workflow") { if (p.text) await notifySlackText(accountId, p.text, { keyring: d.keyring, sender: d.slack }); return; }
  const info = await withWorker(accountId, async (tx) => {
    const c = p.candidateId ? (await tx.execute(sql`select name, job_id from app.candidates where id = ${p.candidateId}::uuid and account_id = ${accountId}::uuid and deleted_at is null and anonymized_at is null`)).rows[0] as { name: string; job_id: string | null } | undefined : undefined;
    const jobId = p.jobId ?? c?.job_id ?? null;
    const j = jobId ? (await tx.execute(sql`select title from app.jobs where id = ${jobId}::uuid and account_id = ${accountId}::uuid`)).rows[0] as { title: string } | undefined : undefined;
    const iv = p.interviewId ? (await tx.execute(sql`select scheduled_at from app.interviews where id = ${p.interviewId}::uuid and account_id = ${accountId}::uuid`)).rows[0] as { scheduled_at: string | Date | null } | undefined : undefined;
    return { candidate: c ? safeName(c.name) : undefined, job: j?.title, when: iv?.scheduled_at ? new Date(iv.scheduled_at).toISOString().replace("T", " ").slice(0, 16) + " UTC" : undefined };
  });
  await notifySlack(accountId, p.event as SlackEvent, info, { keyring: d.keyring, sender: d.slack }); // never throws; best effort
}

/** One pass over the queue. Returns how many were sent, skipped, retried and given up. */
export async function processOutbox(d: OutboxDeps & { batch?: number; accountIds?: string[] }): Promise<{ sent: number; skipped: number; retried: number; dead: number }> {
  const out = { sent: 0, skipped: 0, retried: 0, dead: 0 };
  for (const row of await claimOutbox(d.batch ?? 10, d.accountIds)) {
    try {
      if (!row.account_id) throw new Permanent("no workspace");
      if (row.type === "email") await sendEmail(row, d); else await sendSlack(row, d);
      await finish(row.id, true, null, row.attempts); out.sent++;
    } catch (e) {
      if (e instanceof Skip) { await finish(row.id, true, e.message, row.attempts); out.skipped++; }
      else if (e instanceof Permanent || e instanceof z.ZodError) { await finish(row.id, false, null, row.attempts); out.dead++; console.error("[worker] outbox item given up:", e instanceof Permanent ? e.message : "invalid payload"); }
      else { await finish(row.id, false, "temporary failure", row.attempts); if (row.attempts >= MAX_ATTEMPTS) out.dead++; else out.retried++; console.error("[worker] outbox item failed:", (e as { name?: string })?.name ?? "error"); }
    }
  }
  return out;
}
