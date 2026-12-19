import { Router, type RequestHandler } from "express";
import { sql } from "drizzle-orm";
import { z } from "zod";
import { INTEGRATION_KINDS, INTEGRATION_PROVIDERS } from "../../shared/app-constants";
import { withTenant } from "../tenant/tenant";
import type { Keyring } from "../secrets/keyring";
import { readSecrets, writeSecrets, SecretUnreadableError } from "../secrets/store";
import { isSlackWebhookUrl } from "../security/url-guard";
import { audit, badRequest, ctxOf, h, notFound, uuidSchema } from "./http";

export interface IntegrationsDeps { authenticate: RequestHandler; requireTenant: RequestHandler; rateLimit: RequestHandler; keyring: Keyring; appUrl: string }

const SECRETISH = /(token|secret|password|passwd|apikey|authorization|authheader|bearer|credential|privatekey|signingkey|accesskey|cookie)/;
const SECRETISH_EXACT = /^(pat|pass|pwd|auth|jwt|key|session|sid)$/;
/** Compare keys without case, punctuation or look-alike characters (NFKC), so "API-Key" and "ａｐｉＫｅｙ" are caught too. */
const squash = (k: string) => k.normalize("NFKC").toLowerCase().replace(/[^a-z0-9]/g, "");
const JWT_LIKE = /^eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\./;
/** config holds settings only. Reject credential-looking keys and values, at any depth (too deep also counts as rejected). */
function hasSecretLooking(v: unknown, depth = 0): boolean {
  if (typeof v === "string") return JWT_LIKE.test(v) || /^https?:\/\/[^/\s]*@/.test(v) || /^http:\/\//i.test(v);
  if (v === null || typeof v !== "object") return false;
  if (depth > 6) return true;
  const entries = Array.isArray(v) ? v.map((x) => ["", x] as const) : Object.entries(v as Record<string, unknown>);
  return entries.some(([k, x]) => SECRETISH.test(squash(k)) || SECRETISH_EXACT.test(squash(k)) || hasSecretLooking(x, depth + 1));
}
const config = z.record(z.string().max(100), z.unknown()).refine((c) => !hasSecretLooking(c), "Secrets do not belong in settings")
  .refine((c) => JSON.stringify(c).length < 60_000, "Settings are too large");

const text = (n: number) => z.string().trim().max(n);
const createSchema = z.object({
  provider: z.enum(INTEGRATION_PROVIDERS),
  personal: z.boolean().default(false),
  displayName: text(200).nullable().optional(),
  kind: z.enum(INTEGRATION_KINDS).optional(),
  syncDirection: z.enum(["one-way", "two-way"]).nullable().optional(),
  config: config.default({}),
}).strict();
const updateSchema = z.object({
  displayName: text(200).nullable().optional(),
  syncDirection: z.enum(["one-way", "two-way"]).nullable().optional(),
  isEnabled: z.boolean().optional(),
  config: config.optional(),
}).strict();
const secretsSchema = z.object({
  secrets: z.record(z.string().regex(/^[A-Za-z][A-Za-z0-9_]{0,63}$/), z.string().max(8192).nullable())
    .refine((s) => Object.keys(s).length >= 1 && Object.keys(s).length <= 20, "Between 1 and 20 secrets"),
  expiresAt: z.string().datetime().nullable().optional(),
  /** Throw away whatever is stored and keep only these keys (recovery when the old secret cannot be read). */
  replace: z.boolean().optional(),
}).strict();

/** A provider only counts as connected once its essential secret is present. */
const REQUIRED: Record<string, string[]> = { calendly: ["accessToken", "signingKey"], "google-calendar": ["refreshToken"], gmail: ["refreshToken"], slack: ["webhookUrl"], openrouter: ["apiKey"] };
/** MFA (aal2) is required to change secrets whatever the role. */
const needAal2: RequestHandler = (req, res, next) => (req.auth?.aal === "aal2" ? next() : res.status(403).json({ message: "Confirm with your authenticator app first", code: "mfa_required" }));

/** Providers that receive calendar webhooks and can have a booking page. */
const CALENDAR_PROVIDERS = new Set(["calendly", "google-calendar"]);

const COLS = sql.raw("id, account_id, user_id, provider, display_name, kind, status, sync_direction, is_enabled, config, booking_slug, last_synced_at, last_sync_status, last_error, last_error_at, created_at, updated_at");

const view = (r: Record<string, any>) => ({
  id: r.id, provider: r.provider, personal: r.user_id !== null, userId: r.user_id, displayName: r.display_name, kind: r.kind,
  status: r.status, syncDirection: r.sync_direction, isEnabled: r.is_enabled, config: r.config, bookingSlug: r.booking_slug,
  lastSyncedAt: r.last_synced_at, lastSyncStatus: r.last_sync_status, lastError: r.last_error, lastErrorAt: r.last_error_at,
  createdAt: r.created_at, updatedAt: r.updated_at,
});

/** Secrets are write-only through this API: names are shown, values never leave the server. */
export function createIntegrationsRouter(d: IntegrationsDeps) {
  const r = Router();
  r.use(d.authenticate, d.requireTenant);
  r.use((req, res, next) => (req.method === "GET" ? next() : d.rateLimit(req, res, next)));
  r.use((_req, res, next) => { res.set("Cache-Control", "no-store"); next(); });

  r.get("/", h(async (req, res) => {
    const ctx = ctxOf(req);
    const rows = await withTenant(ctx, async (tx) =>
      (await tx.execute(sql`select ${COLS} from app.integrations where account_id = ${ctx.accountId}::uuid and (user_id is null or user_id = ${ctx.userId}::uuid) order by provider, created_at, id`)).rows);
    res.json(rows.map(view));
  }));

  r.post("/", h(async (req, res) => {
    const body = createSchema.safeParse(req.body);
    if (!body.success) return badRequest(res, body.error);
    const ctx = ctxOf(req);
    const b = body.data;
    if (b.personal && !CALENDAR_PROVIDERS.has(b.provider) && b.provider !== "gmail") return res.status(400).json({ message: "This provider is set up for the whole workspace" });
    if (!b.personal && (b.provider === "calendly" || b.provider === "google-calendar" || b.provider === "gmail")) return res.status(400).json({ message: "This provider is connected by each person" });
    const row = await withTenant(ctx, async (tx) => {
      const ins = await tx.execute(sql`insert into app.integrations (account_id, user_id, provider, display_name, kind, status, sync_direction, is_enabled, config)
        values (${ctx.accountId}::uuid, ${b.personal ? ctx.userId : null}::uuid, ${b.provider}::text, ${b.displayName ?? null}::text, ${b.kind ?? "builtin"}::text,
                'disconnected', ${b.syncDirection ?? null}::text, true, ${JSON.stringify(b.config)}::jsonb) returning id`);
      const id = (ins.rows[0] as { id: string }).id;
      await audit(tx, "integration.create", "integration", id, { provider: b.provider });
      return (await tx.execute(sql`select ${COLS} from app.integrations where id = ${id}::uuid and account_id = ${ctx.accountId}::uuid`)).rows[0];
    });
    res.status(201).json(view(row as Record<string, any>));
  }));

  r.get("/:id", h(async (req, res) => {
    const id = uuidSchema.safeParse(req.params.id);
    if (!id.success) return notFound(res);
    const ctx = ctxOf(req);
    const out = await withTenant(ctx, async (tx) => {
      const row = (await tx.execute(sql`select ${COLS} from app.integrations where id = ${id.data}::uuid and account_id = ${ctx.accountId}::uuid`)).rows[0];
      if (!row) return null;
      let secretNames: string[] = []; let secretsReadable = true;
      try { secretNames = Object.keys((await readSecrets(tx, d.keyring, id.data)) ?? {}); }
      catch (e) { if (e instanceof SecretUnreadableError) secretsReadable = false; else throw e; }
      return { ...view(row as Record<string, any>), secretNames, secretsReadable };
    });
    if (!out) return notFound(res);
    res.json(out);
  }));

  r.patch("/:id", h(async (req, res) => {
    const id = uuidSchema.safeParse(req.params.id);
    const body = updateSchema.safeParse(req.body);
    if (!id.success) return notFound(res);
    if (!body.success) return badRequest(res, body.error);
    const b = body.data;
    if (!Object.keys(b).length) return res.status(400).json({ message: "Nothing to update" });
    const ctx = ctxOf(req);
    const row = await withTenant(ctx, async (tx) => {
      const upd = await tx.execute(sql`update app.integrations set
          display_name = case when ${"displayName" in b} then ${b.displayName ?? null}::text else display_name end,
          sync_direction = case when ${"syncDirection" in b} then ${b.syncDirection ?? null}::text else sync_direction end,
          is_enabled = coalesce(${b.isEnabled ?? null}::boolean, is_enabled),
          config = coalesce(${b.config ? JSON.stringify(b.config) : null}::jsonb, config)
        where id = ${id.data}::uuid and account_id = ${ctx.accountId}::uuid returning id`);
      if (!upd.rows.length) return null;
      await audit(tx, "integration.update", "integration", id.data, { fields: Object.keys(b) });
      return (await tx.execute(sql`select ${COLS} from app.integrations where id = ${id.data}::uuid`)).rows[0];
    });
    if (!row) return notFound(res);
    res.json(view(row as Record<string, any>));
  }));

  r.put("/:id/secrets", needAal2, h(async (req, res) => {
    const id = uuidSchema.safeParse(req.params.id);
    const body = secretsSchema.safeParse(req.body);
    if (!id.success) return notFound(res);
    if (!body.success) return badRequest(res, body.error);
    const ctx = ctxOf(req);
    const names = await withTenant(ctx, async (tx) => {
      const vis = (await tx.execute(sql`select provider from app.integrations where id = ${id.data}::uuid and account_id = ${ctx.accountId}::uuid`)).rows[0] as { provider: string } | undefined;
      if (!vis) return null;
      const wh = body.data.secrets.webhookUrl;
      if (vis.provider === "slack" && typeof wh === "string" && !isSlackWebhookUrl(wh)) return "bad-slack" as const;
      const n = await writeSecrets(tx, d.keyring, id.data, body.data.secrets, body.data.expiresAt ? new Date(body.data.expiresAt) : null, body.data.replace === true);
      const have = new Set(n ?? []);
      const ready = (REQUIRED[vis.provider] ?? []).every((k) => have.has(k)) && have.size > 0;
      if (ready) await tx.execute(sql`update app.integrations set status = 'connected', last_error = null, last_error_at = null where id = ${id.data}::uuid and account_id = ${ctx.accountId}::uuid`);
      else await tx.execute(sql`update app.integrations set status = 'disconnected' where id = ${id.data}::uuid and account_id = ${ctx.accountId}::uuid`);
      return n;
    });
    if (!names) return notFound(res);
    if (names === "bad-slack") return res.status(400).json({ message: "Webhook must be a Slack incoming webhook URL (https://hooks.slack.com/services/...)" });
    res.json({ secretNames: names });
  }));

  r.post("/:id/rotate-webhook-token", needAal2, h(async (req, res) => {
    const id = uuidSchema.safeParse(req.params.id);
    if (!id.success) return notFound(res);
    const ctx = ctxOf(req);
    const out = await withTenant(ctx, async (tx) => {
      const i = (await tx.execute(sql`select provider from app.integrations where id = ${id.data}::uuid and account_id = ${ctx.accountId}::uuid`)).rows[0] as { provider: string } | undefined;
      if (!i) return null;
      if (i.provider !== "calendly") return "unsupported" as const;
      return ((await tx.execute(sql`select app.rotate_webhook_token(${id.data}::uuid) as t`)).rows[0] as { t: string }).t;
    });
    if (out === null) return notFound(res);
    if (out === "unsupported") return res.status(400).json({ message: "This provider has no webhook" });
    res.json({ webhookUrl: `${d.appUrl.replace(/\/+$/, "")}/api/webhooks/calendar/${out}`, note: "Shown once. Paste it into the provider and keep the signing key in the secrets (name: signingKey)." });
  }));

  r.post("/:id/rotate-booking-slug", h(async (req, res) => {
    const id = uuidSchema.safeParse(req.params.id);
    if (!id.success) return notFound(res);
    const ctx = ctxOf(req);
    const slug = await withTenant(ctx, async (tx) => {
      const i = (await tx.execute(sql`select user_id from app.integrations where id = ${id.data}::uuid and account_id = ${ctx.accountId}::uuid`)).rows[0] as { user_id: string | null } | undefined;
      if (!i || !i.user_id) return null;
      return ((await tx.execute(sql`select app.rotate_booking_slug(${id.data}::uuid) as s`)).rows[0] as { s: string }).s;
    });
    if (!slug) return notFound(res);
    res.json({ bookingSlug: slug });
  }));

  r.delete("/:id", h(async (req, res) => {
    const id = uuidSchema.safeParse(req.params.id);
    if (!id.success) return notFound(res);
    const ctx = ctxOf(req);
    const ok = await withTenant(ctx, async (tx) => {
      const del = await tx.execute(sql`delete from app.integrations where id = ${id.data}::uuid and account_id = ${ctx.accountId}::uuid returning id`);
      if (!del.rows.length) return false;
      await audit(tx, "integration.delete", "integration", id.data, {});
      return true;
    });
    if (!ok) return notFound(res);
    res.status(204).end();
  }));

  return r;
}
