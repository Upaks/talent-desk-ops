import { Router, type RequestHandler } from "express";
import { and, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { jobs } from "../../shared/app-schema";
import { withTenant, type Tx } from "../tenant/tenant";
import type { Keyring } from "../secrets/keyring";
import { readSecrets } from "../secrets/store";
import { OutboundError } from "../integrations/outbound";
import type { ExternalApis } from "../integrations/external-apis";
import { applyImport, fetchExternalContacts, MAX_CREATES, planImport } from "../integrations/crm-import";
import type { SlackSender } from "../integrations/slack";
import { audit, badRequest, ctxOf, h, notFound, uuidSchema } from "./http";

export interface ConnectorDeps {
  authenticate: RequestHandler; requireTenant: RequestHandler; rateLimit: RequestHandler;
  keyring: Keyring; apis: ExternalApis; slack: SlackSender;
}

const executeSchema = z.object({
  createNew: z.boolean().default(false),
  /** Which outside contacts to turn into new candidates. Nothing is created unless chosen (or selectAll). */
  selectedIds: z.array(z.string().min(1).max(100)).max(MAX_CREATES).default([]),
  selectAll: z.boolean().default(false),
  jobId: z.string().uuid().nullable().optional(),
  /** The hash returned by the preview the person looked at; if the data changed since, nothing is applied. */
  planHash: z.string().regex(/^[0-9a-f]{32}$/).optional(),
}).strict();
const FETCH_LIMIT = 300;

/** Sync and test actions for connected services. Workspace integrations are admin/ceo/coo only (the database enforces it). */
export function createConnectorsRouter(d: ConnectorDeps) {
  const r = Router();
  r.use(d.authenticate, d.requireTenant, d.rateLimit);
  r.use((_req, res, next) => { res.set("Cache-Control", "no-store"); next(); });

  const load = async (tx: Tx, id: string, accountId: string) => {
    const row = (await tx.execute(sql`select id, provider, status, is_enabled, config from app.integrations where id = ${id}::uuid and account_id = ${accountId}::uuid`)).rows[0] as
      { id: string; provider: string; status: string; is_enabled: boolean; config: any } | undefined;
    if (!row) return null;
    return { ...row, secrets: (await readSecrets(tx, d.keyring, id)) ?? {} };
  };
  const note = (tx: Tx, id: string, accountId: string, text: string, ok: boolean) =>
    tx.execute(sql`update app.integrations set last_sync_status = ${text.slice(0, 200)}::text, ${ok ? sql`last_synced_at = now(), last_error = null` : sql`last_error = ${text.slice(0, 200)}::text, last_error_at = now()`} where id = ${id}::uuid and account_id = ${accountId}::uuid`);

  async function run(req: any, res: any, mode: "preview" | "execute") {
    const id = uuidSchema.safeParse(req.params.id);
    if (!id.success) return notFound(res);
    const body = mode === "execute" ? executeSchema.safeParse(req.body ?? {}) : z.object({}).strict().safeParse(req.body ?? {});
    if (!body.success) return badRequest(res, body.error);
    const ctx = ctxOf(req);
    const opts = (mode === "execute" ? body.data : {}) as z.infer<typeof executeSchema>;
    const integ = await withTenant(ctx, (tx) => load(tx, id.data, ctx.accountId));
    if (!integ) return notFound(res);
    if (integ.provider !== "ghl" && integ.provider !== "airtable") return res.status(400).json({ message: "This service cannot import contacts" });
    if (!integ.is_enabled || integ.status !== "connected" || !integ.secrets.apiKey) return res.status(400).json({ message: "Connect this service first" });
    if (integ.provider === "airtable" && (typeof integ.config?.baseId !== "string" || !integ.config.baseId)) return res.status(400).json({ message: "Add the Airtable base id in the settings first" });
    if (mode === "execute" && opts.jobId) {
      const okJob = await withTenant(ctx, async (tx) => (await tx.select({ id: jobs.id }).from(jobs).where(and(eq(jobs.id, opts.jobId!), eq(jobs.accountId, ctx.accountId)))).length > 0);
      if (!okJob) return res.status(400).json({ message: "That job was not found" });
    }
    let contacts;
    try { // the call to the outside service happens with no database transaction open
      contacts = await fetchExternalContacts(d.apis, integ.provider as "ghl" | "airtable", integ.secrets, integ.config, FETCH_LIMIT + 1);
    } catch (e) {
      const st = e instanceof OutboundError ? e.status : undefined;
      const rejected = st === 401 || st === 403, notFoundish = st === 404 || st === 422;
      const text = rejected ? "The service rejected the saved key" : notFoundish ? "The service could not find that base or table" : "The service could not be reached";
      await withTenant(ctx, (tx) => note(tx, id.data, ctx.accountId, text, false)).catch(() => {});
      return res.status(502).json({ message: rejected ? "The service rejected the saved key. Reconnect it and try again." : notFoundish ? "The service could not find that base or table. Check the settings." : "The service could not be reached. Try again shortly." });
    }
    const truncated = contacts.length > FETCH_LIMIT;
    contacts = contacts.slice(0, FETCH_LIMIT);
    const provider = integ.provider as "ghl" | "airtable";
    const out = await withTenant(ctx, async (tx) => {
      if (mode === "execute") await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${"import:" + id.data}::text, 0))`);
      const plan = await planImport(tx, ctx.accountId, provider, contacts);
      if (mode === "preview") return { ...plan.summary, truncated, planHash: plan.hash, items: plan.items.slice(0, 300) };
      if (opts.planHash && opts.planHash !== plan.hash) return "changed" as const;
      const createIds = new Set(opts.createNew ? plan.items.filter((i) => i.action === "create" && (opts.selectAll || opts.selectedIds.includes(i.externalId))).map((i) => i.externalId) : []);
      const done = await applyImport(tx, ctx.accountId, provider, plan, { createIds, jobId: opts.jobId ?? null });
      await note(tx, id.data, ctx.accountId, `Imported: ${done.updated} updated, ${done.created} created`, true);
      await audit(tx, "integration.import", "integration", id.data, { provider, ...done });
      return { ...done, ...plan.summary, truncated };
    });
    if (out === "changed") return res.status(409).json({ message: "The data changed since the preview. Preview again before importing." });
    res.json(out);
  }

  r.post("/:id/import/preview", h((req, res) => run(req, res, "preview")));
  r.post("/:id/import/execute", h((req, res) => run(req, res, "execute")));

  r.post("/:id/test", h(async (req, res) => {
    const id = uuidSchema.safeParse(req.params.id);
    if (!id.success) return notFound(res);
    const ctx = ctxOf(req);
    const integ = await withTenant(ctx, (tx) => load(tx, id.data, ctx.accountId));
    if (!integ) return notFound(res);
    if (integ.provider !== "slack" || !integ.secrets.webhookUrl) return res.status(400).json({ message: "Add the Slack webhook first" });
    try { await d.slack.send(integ.secrets.webhookUrl, "HireOS test message: Slack is connected."); }
    catch {
      await withTenant(ctx, (tx) => note(tx, id.data, ctx.accountId, "Slack did not accept the test message", false)).catch(() => {});
      return res.status(502).json({ message: "Slack did not accept the message. Check the webhook address." });
    }
    await withTenant(ctx, (tx) => note(tx, id.data, ctx.accountId, "Test message sent", true));
    res.json({ sent: true });
  }));
  return r;
}
