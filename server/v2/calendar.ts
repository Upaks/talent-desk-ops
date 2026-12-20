import { Router, type RequestHandler, type Response } from "express";
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { ProviderError } from "./calendar-providers";
import { sql } from "drizzle-orm";
import { z } from "zod";
import { withPublic, withTenant, withWorker, type Tx } from "../tenant/tenant";
import { parseCookies } from "../auth2/cookies";
import type { Keyring } from "../secrets/keyring";
import { readSecrets, writeSecrets } from "../secrets/store";
import { googleAccessToken as sharedGoogleToken } from "../integrations/google-token";
import { audit, badRequest, ctxOf, h, notFound, uuidSchema } from "./http";
import { availabilitySchema, DEFAULT_AVAILABILITY, generateSlots, type Availability, type Interval } from "./availability";
import type { CalendarProviders } from "./calendar-providers";

export interface CalendarDeps {
  authenticate: RequestHandler;
  requireTenant: RequestHandler;
  rateLimit: RequestHandler;
  verifyCaptcha: (token: string | undefined, ip: string | undefined) => Promise<boolean>;
  keyring: Keyring;
  providers: CalendarProviders;
  appUrl: string;
  /** Separate HMAC key for the OAuth "state" value (derive it from the signing key with a label; never reuse it raw). */
  stateKey: Buffer;
  secureCookies: boolean;
  /** Where the OAuth callback is mounted, e.g. /api/oauth (the state cookie is limited to it). */
  oauthPath: string;
}

const OAUTH_COOKIE = "hireos_oauth";
const needAal2: RequestHandler = (req, res, next) => (req.auth?.aal === "aal2" ? next() : res.status(403).json({ message: "Confirm with your authenticator app first", code: "mfa_required" }));

const sign = (key: Buffer, data: string) => createHmac("sha256", key).update(data).digest("base64url");
function makeState(key: Buffer, p: { u: string; a: string; i: string; n: string }) {
  const body = Buffer.from(JSON.stringify({ ...p, e: Date.now() + 10 * 60_000 })).toString("base64url");
  return `${body}.${sign(key, body)}`;
}
function readState(key: Buffer, state: string | undefined): { u: string; a: string; i: string; n: string } | null {
  if (!state || state.length > 1000) return null;
  const [body, mac] = state.split(".");
  if (!body || !mac) return null;
  const want = Buffer.from(sign(key, body)), got = Buffer.from(mac);
  if (want.length !== got.length || !timingSafeEqual(want, got)) return null;
  try {
    const p = JSON.parse(Buffer.from(body, "base64url").toString());
    if (typeof p.e !== "number" || p.e < Date.now()) return null;
    if (![p.u, p.a, p.i].every((x) => uuidSchema.safeParse(x).success) || typeof p.n !== "string") return null;
    return p;
  } catch { return null; }
}

const COLS = sql.raw("id, config, status, booking_slug");

const googleAccessToken = (tx: Tx, d: Pick<CalendarDeps, "keyring" | "providers">, integrationId: string) => sharedGoogleToken(tx, { keyring: d.keyring, google: d.providers.google }, integrationId);

const ensurePersonal = async (tx: Tx, accountId: string, userId: string, provider: "google-calendar" | "calendly" | "gmail" | "google-sheets") => {
  const ex = (await tx.execute(sql`select id from app.integrations where account_id = ${accountId}::uuid and user_id = ${userId}::uuid and provider = ${provider}::text`)).rows[0] as { id: string } | undefined;
  if (ex) return ex.id;
  const ins = await tx.execute(sql`insert into app.integrations (account_id, user_id, provider, display_name, kind, status, is_enabled, config)
    values (${accountId}::uuid, ${userId}::uuid, ${provider}::text, ${provider === "calendly" ? "Calendly" : provider === "gmail" ? "Gmail" : provider === "google-sheets" ? "Google Sheets" : "Google Calendar"}::text, 'builtin', 'disconnected', true, '{}'::jsonb) returning id`);
  return (ins.rows[0] as { id: string }).id;
};

/** Connect and availability endpoints for the signed-in person. */
export function createCalendarRouter(d: CalendarDeps) {
  const r = Router();
  r.use(d.authenticate, d.requireTenant);
  r.use((_req, res, next) => { res.set("Cache-Control", "no-store"); next(); });
  const redirectUri = `${d.appUrl.replace(/\/+$/, "")}${d.oauthPath}/google/callback`;

  r.post("/google/connect", needAal2, d.rateLimit, h(async (req, res) => {
    const ctx = ctxOf(req);
    const id = await withTenant(ctx, (tx) => ensurePersonal(tx, ctx.accountId, ctx.userId, "google-calendar"));
    const nonce = randomBytes(24).toString("base64url");
    const state = makeState(d.stateKey, { u: ctx.userId, a: ctx.accountId, i: id, n: nonce });
    res.cookie(OAUTH_COOKIE, nonce, { httpOnly: true, sameSite: "lax", secure: d.secureCookies, path: d.oauthPath, maxAge: 10 * 60_000 });
    res.json({ authUrl: d.providers.google.authUrl({ state, redirectUri }) });
  }));

  // Sending email as the person (Gmail "send only" permission). Same Google sign-in screen and callback as the calendar.
  r.post("/gmail/connect", needAal2, d.rateLimit, h(async (req, res) => {
    const ctx = ctxOf(req);
    const id = await withTenant(ctx, (tx) => ensurePersonal(tx, ctx.accountId, ctx.userId, "gmail"));
    const nonce = randomBytes(24).toString("base64url");
    const state = makeState(d.stateKey, { u: ctx.userId, a: ctx.accountId, i: id, n: nonce });
    res.cookie(OAUTH_COOKIE, nonce, { httpOnly: true, sameSite: "lax", secure: d.secureCookies, path: d.oauthPath, maxAge: 10 * 60_000 });
    res.json({ authUrl: d.providers.google.authUrl({ state, redirectUri, purpose: "gmail" }) });
  }));

  // Reading a spreadsheet (read-only permission) so candidates can be imported from it. Same sign-in screen and callback.
  r.post("/sheets/connect", needAal2, d.rateLimit, h(async (req, res) => {
    const ctx = ctxOf(req);
    const id = await withTenant(ctx, (tx) => ensurePersonal(tx, ctx.accountId, ctx.userId, "google-sheets"));
    const nonce = randomBytes(24).toString("base64url");
    const state = makeState(d.stateKey, { u: ctx.userId, a: ctx.accountId, i: id, n: nonce });
    res.cookie(OAUTH_COOKIE, nonce, { httpOnly: true, sameSite: "lax", secure: d.secureCookies, path: d.oauthPath, maxAge: 10 * 60_000 });
    res.json({ authUrl: d.providers.google.authUrl({ state, redirectUri, purpose: "sheets" }) });
  }));

  r.post("/calendly/connect", needAal2, d.rateLimit, h(async (req, res) => {
    const body = z.object({ token: z.string().trim().min(20).max(4000) }).strict().safeParse(req.body);
    if (!body.success) return badRequest(res, body.error);
    const ctx = ctxOf(req);
    let me;
    try { me = await d.providers.calendly.me(body.data.token); }
    catch { return res.status(400).json({ message: "Calendly did not accept that token. Check the Personal Access Token and try again." }); }
    const signingKey = randomBytes(32).toString("hex");
    const out = await withTenant(ctx, async (tx) => {
      const id = await ensurePersonal(tx, ctx.accountId, ctx.userId, "calendly");
      const tok = ((await tx.execute(sql`select app.rotate_webhook_token(${id}::uuid) as t`)).rows[0] as { t: string }).t;
      return { id, url: `${d.appUrl.replace(/\/+$/, "")}/api/webhooks/calendar/${tok}` };
    });
    let sub;
    try { sub = await d.providers.calendly.createWebhook(body.data.token, { url: out.url, orgUri: me.orgUri, userUri: me.userUri, signingKey }); }
    catch { return res.status(502).json({ message: "Calendly would not create the webhook. Check that the token allows webhooks and that this site is reachable." }); }
    await withTenant(ctx, async (tx) => {
      await writeSecrets(tx, d.keyring, out.id, { accessToken: body.data.token, signingKey });
      await tx.execute(sql`update app.integrations set status = 'connected', last_error = null, last_error_at = null,
        config = config || ${JSON.stringify({ calendlyUserUri: me.userUri, webhookSubscription: sub.subscriptionUri })}::jsonb
        where id = ${out.id}::uuid and account_id = ${ctx.accountId}::uuid`);
      await audit(tx, "integration.calendly_connect", "integration", out.id, {});
    });
    res.json({ connected: true, integrationId: out.id });
  }));

  r.get("/:id/availability", h(async (req, res) => {
    const id = uuidSchema.safeParse(req.params.id);
    if (!id.success) return notFound(res);
    const ctx = ctxOf(req);
    const row = await withTenant(ctx, async (tx) => (await tx.execute(sql`select config from app.integrations where id = ${id.data}::uuid and account_id = ${ctx.accountId}::uuid and user_id = ${ctx.userId}::uuid`)).rows[0] as { config: any } | undefined);
    if (!row) return notFound(res);
    const a = availabilitySchema.safeParse(row.config?.availability);
    res.json(a.success ? a.data : DEFAULT_AVAILABILITY);
  }));

  r.put("/:id/availability", h(async (req, res) => {
    const id = uuidSchema.safeParse(req.params.id);
    const body = availabilitySchema.safeParse(req.body);
    if (!id.success) return notFound(res);
    if (!body.success) return res.status(400).json({ message: "Please check the working hours, time zone and meeting link", fields: body.error.issues.map((i) => i.path.join(".")) });
    const ctx = ctxOf(req);
    const ok = await withTenant(ctx, async (tx) => {
      const u = await tx.execute(sql`update app.integrations set config = config || ${JSON.stringify({ availability: body.data })}::jsonb
        where id = ${id.data}::uuid and account_id = ${ctx.accountId}::uuid and user_id = ${ctx.userId}::uuid returning id`);
      if (!u.rows.length) return false;
      await audit(tx, "integration.availability_update", "integration", id.data, {});
      return true;
    });
    if (!ok) return notFound(res);
    res.json(body.data);
  }));
  return r;
}

/** Google redirects the browser here. No session cookie arrives (Strict cookies), so the signed state + nonce cookie carry the proof. */
export function createOAuthCallbackRouter(d: CalendarDeps) {
  const r = Router();
  const redirectUri = `${d.appUrl.replace(/\/+$/, "")}${d.oauthPath}/google/callback`;
  const back = (res: Response, q: string) => { res.clearCookie(OAUTH_COOKIE, { path: d.oauthPath }); res.set("Cache-Control", "no-store").set("Referrer-Policy", "no-referrer").redirect(`${d.appUrl.replace(/\/+$/, "")}/integrations?${q}`); };
  r.get("/google/callback", d.rateLimit, h(async (req, res) => {
    const st = readState(d.stateKey, typeof req.query.state === "string" ? req.query.state : undefined);
    const nonce = parseCookies(req.headers.cookie)[OAUTH_COOKIE];
    if (!st || !nonce || nonce.length !== st.n.length || !timingSafeEqual(Buffer.from(nonce), Buffer.from(st.n))) return back(res, "error=invalid_state");
    if (typeof req.query.code !== "string" || !req.query.code || req.query.code.length > 2000) return back(res, "error=oauth_cancelled");
    try {
      const t = await d.providers.google.exchangeCode(req.query.code, redirectUri);
      if (!t.refreshToken) return back(res, "error=no_refresh_token");
      let which = "";
      const ok = await withTenant({ userId: st.u, accountId: st.a }, async (tx) => {
        const mine = await tx.execute(sql`select id, provider from app.integrations where id = ${st.i}::uuid and account_id = ${st.a}::uuid and user_id = ${st.u}::uuid and provider in ('google-calendar', 'gmail', 'google-sheets')`);
        if (!mine.rows.length) return false;
        which = (mine.rows[0] as { provider: string }).provider;
        await writeSecrets(tx, d.keyring, st.i, { refreshToken: t.refreshToken!, accessToken: t.accessToken, accessTokenExpiresAt: String(Date.now() + t.expiresInSec * 1000) });
        await tx.execute(sql`update app.integrations set status = 'connected', last_error = null, last_error_at = null,
          config = config || ${JSON.stringify(t.email ? { email: t.email } : {})}::jsonb where id = ${st.i}::uuid and account_id = ${st.a}::uuid`);
        await audit(tx, "integration.google_connect", "integration", st.i, {});
        return true;
      });
      return back(res, ok ? (which === "gmail" ? "gmail_connected=true" : which === "google-sheets" ? "sheets_connected=true" : "google_calendar_connected=true") : "error=invalid_state");
    } catch (e) {
      console.error("google callback failed:", (e as { name?: string })?.name ?? "error");
      return back(res, "error=oauth_failed");
    }
  }));
  return r;
}

const GENERIC_NO = { message: "That time can't be booked. Pick another time, or check that you used the email address from your invitation." };

/** The public self-booking page. The slug is the only credential; answers reveal nothing about candidates. */
export function createPublicBookingRouter(d: CalendarDeps) {
  const r = Router();
  r.use((_req, res, next) => { res.set("Cache-Control", "no-store").set("Referrer-Policy", "no-referrer"); next(); });
  // short-lived cache so a flood of slot requests cannot hammer the calendar provider; booking always checks fresh
  const slotCache = new Map<string, { until: number; slots: Interval[] }>();
  const slugOk = (s: unknown): s is string => typeof s === "string" && /^[A-Za-z0-9_-]{22,128}$/.test(s);

  const load = (slug: string) => withPublic(async (tx) =>
    (await tx.execute(sql`select account_id, integration_id, provider, interviewer_name, company, config from app.public_booking(${slug}::text)`)).rows[0] as
      { account_id: string; integration_id: string; provider: string; interviewer_name: string | null; company: string; config: any } | undefined);
  const availOf = (cfg: any): Availability => { const a = availabilitySchema.safeParse(cfg?.availability); return a.success ? a.data : DEFAULT_AVAILABILITY; };

  /** Free slots for [from,to): working hours, minus interviews already booked, minus the person's calendar. Throws if the calendar cannot be read (fail closed). */
  async function slotsFor(slug: string, b: NonNullable<Awaited<ReturnType<typeof load>>>, from: Date, to: Date): Promise<Interval[]> {
    const a = availOf(b.config);
    const booked = await withPublic(async (tx) => (await tx.execute(sql`select scheduled_at from app.public_booked_times(${slug}::text, ${from.toISOString()}::timestamptz, ${to.toISOString()}::timestamptz)`)).rows as { scheduled_at: Date }[]);
    const busy: Interval[] = booked.map((x) => ({ start: new Date(x.scheduled_at), end: new Date(new Date(x.scheduled_at).getTime() + a.slotDuration * 60_000) }));
    if (b.provider === "google-calendar") {
      let token: string | null;
      try { token = await withWorker(b.account_id, (tx) => googleAccessToken(tx, d, b.integration_id)); }
      catch (e) {
        // the person revoked access (or the refresh token expired): show the integration as broken instead of failing silently forever
        if (e instanceof ProviderError && (e.status === 400 || e.status === 401)) {
          await withWorker(b.account_id, (tx) => tx.execute(sql`select app.flag_integration_error(${b.integration_id}::uuid, 'Google no longer accepts the saved sign-in. Reconnect your calendar.')`)).catch(() => {});
        }
        throw e;
      }
      if (!token) throw new Error("calendar not connected");
      busy.push(...(await d.providers.google.freeBusy(token, from, to))); // network call outside any database transaction
    }
    return generateSlots(from, to, a, busy);
  }

  r.get("/:slug", d.rateLimit, h(async (req, res) => {
    if (!slugOk(req.params.slug)) return notFound(res);
    const b = await load(req.params.slug);
    if (!b) return notFound(res);
    const a = availOf(b.config);
    res.json({ interviewerName: b.interviewer_name, company: b.company, timeZone: a.timeZone, slotMinutes: a.slotDuration });
  }));

  r.get("/:slug/slots", d.rateLimit, h(async (req, res) => {
    if (!slugOk(req.params.slug)) return notFound(res);
    const q = z.object({ from: z.string().datetime().optional(), to: z.string().datetime().optional() }).safeParse(req.query);
    if (!q.success) return badRequest(res, q.error);
    const from = q.data.from ? new Date(q.data.from) : new Date();
    const to = q.data.to ? new Date(q.data.to) : new Date(from.getTime() + 14 * 86_400_000);
    if (!(to > from) || to.getTime() - from.getTime() > 14 * 86_400_000) return res.status(400).json({ message: "Ask for at most 14 days at a time" });
    const b = await load(req.params.slug);
    if (!b) return notFound(res);
    try {
      const key = `${req.params.slug}|${from.toISOString()}|${to.toISOString()}`;
      const hit = slotCache.get(key);
      const list = hit && hit.until > Date.now() ? hit.slots : await slotsFor(req.params.slug, b, from, to);
      if (!hit || hit.until <= Date.now()) { if (slotCache.size > 500) slotCache.clear(); slotCache.set(key, { until: Date.now() + 20_000, slots: list }); }
      const slots = list.slice(0, 1500);
      res.json({ slots: slots.map((s) => ({ start: s.start.toISOString(), end: s.end.toISOString() })) });
    } catch (e) {
      console.error("slot lookup failed:", (e as { name?: string })?.name ?? "error");
      res.status(503).json({ message: "Times can't be loaded right now. Please try again shortly." });
    }
  }));

  r.post("/:slug/book", d.rateLimit, h(async (req, res) => {
    if (!slugOk(req.params.slug)) return notFound(res);
    const body = z.object({ email: z.string().trim().email().max(320), start: z.string().datetime(), captchaToken: z.string().max(4000).optional(), code: z.string().regex(/^[0-9a-f]{48}$/) }).strict().safeParse(req.body);
    if (!body.success) return res.status(409).json(GENERIC_NO); // a missing or malformed code looks like any other refusal
    if (!(await d.verifyCaptcha(body.data.captchaToken, req.ip))) return res.status(400).json({ message: "CAPTCHA verification failed" });
    const b = await load(req.params.slug);
    if (!b) return notFound(res);
    const start = new Date(body.data.start);
    const a = availOf(b.config);
    let free: Interval[];
    try { free = await slotsFor(req.params.slug, b, new Date(start.getTime() - 1), new Date(start.getTime() + a.slotDuration * 60_000)); }
    catch { return res.status(503).json({ message: "Times can't be loaded right now. Please try again shortly." }); }
    if (!free.some((s) => s.start.getTime() === start.getTime())) return res.status(409).json(GENERIC_NO);
    const ok = await withPublic(async (tx) =>
      (await tx.execute(sql`select app.book_slot(${req.params.slug}::text, ${body.data.email}::text, ${start.toISOString()}::timestamptz, ${a.slotDuration}::int, ${body.data.code}::text) as ok`)).rows[0] as { ok: boolean });
    if (!ok.ok) return res.status(409).json(GENERIC_NO);
    // The interview is booked. Everything below is best effort: the booking itself already stands.
    // Where to meet: the interviewer's own fixed link if they set one, otherwise a Google Meet link made for this booking.
    const meet = { link: a.meetingLink ?? null as string | null };
    if (b.provider === "google-calendar") {
      try {
        const token = await withWorker(b.account_id, (tx) => googleAccessToken(tx, d, b.integration_id)); // the network call below stays outside any transaction
        if (token) {
          const ev = await d.providers.google.createEvent(token, {
            summary: "Interview (HireOS)",
            description: `Interview booked through HireOS with ${body.data.email}.${meet.link ? `\n\nJoin here: ${meet.link}` : ""}`,
            start, end: new Date(start.getTime() + a.slotDuration * 60_000), attendeeEmail: body.data.email,
            meet: !meet.link, ...(meet.link ? { location: meet.link } : {}),
          });
          if (!meet.link && ev.meetUrl) meet.link = ev.meetUrl;
        }
      } catch (e) { console.error("calendar event failed:", (e as { name?: string })?.name ?? "error"); }
    }
    if (meet.link) {
      // save the link on the interview and into the confirmation email still waiting in the queue
      try {
        await withWorker(b.account_id, async (tx) => {
          const iv = (await tx.execute(sql`select i.id from app.interviews i
              join app.integrations g on g.id = ${b.integration_id}::uuid and g.account_id = i.account_id and g.user_id = i.interviewer_id
             where i.account_id = ${b.account_id}::uuid and i.scheduled_at = ${start.toISOString()}::timestamptz and i.status = 'scheduled' and i.external_event_id like 'self:%'
               and i.candidate_id in (select c.id from app.candidates c where c.account_id = ${b.account_id}::uuid and lower(c.email::text) = lower(${body.data.email}::text))
             order by i.created_at desc limit 1`)).rows[0] as { id: string } | undefined;
          if (iv) await tx.execute(sql`select app.attach_interview_meeting(${iv.id}::uuid, ${meet.link}::text)`);
        });
      } catch (e) { console.error("saving the meeting link failed:", (e as { code?: string })?.code ?? "", String((e as { message?: string })?.message ?? "error").slice(0, 200)); }
    }
    slotCache.clear();
    res.json({ booked: true, start: start.toISOString(), minutes: a.slotDuration, meetingLink: meet.link });
  }));
  return r;
}
