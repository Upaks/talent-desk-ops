import { Router, type RequestHandler } from "express";
import multer from "multer";
import { randomUUID } from "node:crypto";
import { and, desc, eq, sql } from "drizzle-orm";
import { candidates, offers } from "../../shared/app-schema";
import { withPublic, withTenant, type Tx } from "../tenant/tenant";
import { requireRole } from "../auth2/authenticate";
import { validateFile } from "../security/file-upload";
import { audit, badRequest, ctxOf, h, notFound, uuidSchema } from "./http";
import { createOfferSchema, respondOfferSchema, sendOfferSchema, updateOfferSchema } from "./schemas";
import type { FileStore } from "./resume-store";
import { z } from "zod";
import { queueEmail } from "./candidates";

export interface OffersDeps {
  authenticate: RequestHandler;
  requireTenant: RequestHandler;
  contractStore: FileStore;
  /** Public site address used to build the acceptance link, e.g. https://app.example.com */
  appUrl: string;
}

const DIRECTOR = requireRole(4); // every offer action is director and above (also enforced by the database)
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024, files: 1, fields: 0 } });

export function createOffersRouter(d: OffersDeps) {
  const r = Router();
  r.use(d.authenticate, d.requireTenant, DIRECTOR);

  const one = async (tx: Tx, id: string, accountId: string) =>
    (await tx.select().from(offers).where(and(eq(offers.id, id), eq(offers.accountId, accountId))))[0];
  const view = ({ contractPath, ...o }: typeof offers.$inferSelect) => ({ ...o, hasContract: !!contractPath });

  r.get("/", h(async (req, res) => {
    const q = z.object({ candidateId: z.string().uuid().optional() }).safeParse(req.query);
    if (!q.success) return badRequest(res, q.error);
    const ctx = ctxOf(req);
    const rows = await withTenant(ctx, (tx) => tx.select().from(offers)
      .where(and(eq(offers.accountId, ctx.accountId), q.data.candidateId ? eq(offers.candidateId, q.data.candidateId) : undefined))
      .orderBy(desc(offers.createdAt)).limit(200));
    res.json(rows.map(view));
  }));

  r.post("/", h(async (req, res) => {
    const body = createOfferSchema.safeParse(req.body);
    if (!body.success) return badRequest(res, body.error);
    const ctx = ctxOf(req);
    const { candidateId, compensationAmount, ...v } = body.data;
    const row = await withTenant(ctx, async (tx) => {
      const [cand] = await tx.select({ id: candidates.id }).from(candidates).where(and(eq(candidates.id, candidateId), eq(candidates.accountId, ctx.accountId)));
      if (!cand) return null;
      // explicit column list: the app role may only write these columns (status, token and dates are set by functions)
      const ins = await tx.execute(sql`insert into app.offers (account_id, candidate_id, offer_type, compensation_amount, compensation_currency, compensation_period, compensation_notes, start_date, notes, contract_link)
        values (${ctx.accountId}::uuid, ${candidateId}::uuid, ${v.offerType}::text, ${compensationAmount ?? null}::numeric, ${v.compensationCurrency ?? null}::text, ${v.compensationPeriod ?? null}::text, ${v.compensationNotes ?? null}::text, ${v.startDate ?? null}::date, ${v.notes ?? null}::text, ${v.contractLink ?? null}::text) returning id`);
      const o = (await one(tx, (ins.rows[0] as { id: string }).id, ctx.accountId))!;
      await audit(tx, "offer.create", "offer", o.id, { candidateId });
      return o;
    });
    if (!row) return notFound(res);
    res.status(201).json(view(row));
  }));

  r.get("/:id", h(async (req, res) => {
    const id = uuidSchema.safeParse(req.params.id);
    if (!id.success) return notFound(res);
    const ctx = ctxOf(req);
    const o = await withTenant(ctx, (tx) => one(tx, id.data, ctx.accountId));
    if (!o) return notFound(res);
    res.json(view(o));
  }));

  r.patch("/:id", h(async (req, res) => {
    const id = uuidSchema.safeParse(req.params.id);
    const body = updateOfferSchema.safeParse(req.body);
    if (!id.success) return notFound(res);
    if (!body.success) return badRequest(res, body.error);
    if (!Object.keys(body.data).length) return res.status(400).json({ message: "Nothing to update" });
    const ctx = ctxOf(req);
    const { compensationAmount, ...rest } = body.data;
    const set = { ...rest, ...(compensationAmount !== undefined ? { compensationAmount: compensationAmount === null ? null : compensationAmount.toFixed(2) } : {}) };
    const out = await withTenant(ctx, async (tx) => {
      const cur = await one(tx, id.data, ctx.accountId);
      if (!cur) return { kind: "missing" as const };
      if (cur.status !== "draft") return { kind: "locked" as const };
      if (body.data.contractLink && cur.contractPath) return { kind: "both" as const };
      const [o] = await tx.update(offers).set(set).where(and(eq(offers.id, id.data), eq(offers.accountId, ctx.accountId))).returning();
      await audit(tx, "offer.update", "offer", id.data, { fields: Object.keys(body.data) });
      return { kind: "ok" as const, o };
    });
    if (out.kind === "missing") return notFound(res);
    if (out.kind === "locked") return res.status(409).json({ message: "A sent offer can no longer be edited" });
    if (out.kind === "both") return res.status(409).json({ message: "This offer already has an uploaded contract. Remove it before adding a link." });
    res.json(view(out.o));
  }));

  r.delete("/:id", h(async (req, res) => {
    const id = uuidSchema.safeParse(req.params.id);
    if (!id.success) return notFound(res);
    const ctx = ctxOf(req);
    const out = await withTenant(ctx, async (tx) => {
      const cur = await one(tx, id.data, ctx.accountId);
      if (!cur) return "missing" as const;
      if (cur.status !== "draft") return "locked" as const;
      await tx.delete(offers).where(and(eq(offers.id, id.data), eq(offers.accountId, ctx.accountId)));
      await audit(tx, "offer.delete", "offer", id.data, {});
      return "ok" as const;
    });
    if (out === "missing") return notFound(res);
    if (out === "locked") return res.status(409).json({ message: "Only draft offers can be deleted" });
    res.status(204).end();
  }));

  // Sends (or re-sends with a fresh link). The raw token is returned ONCE: only its hash is stored.
  r.post("/:id/send", h(async (req, res) => {
    const id = uuidSchema.safeParse(req.params.id);
    const body = sendOfferSchema.safeParse(req.body ?? {});
    if (!id.success) return notFound(res);
    if (!body.success) return badRequest(res, body.error);
    const ctx = ctxOf(req);
    const out = await withTenant(ctx, async (tx) => {
      if (!(await one(tx, id.data, ctx.accountId))) return null;
      const t = (await tx.execute(sql`select app.send_offer(${id.data}::uuid, ${body.data.validDays}::int) as token`)).rows[0] as { token: string };
      const offer = await one(tx, id.data, ctx.accountId);
      const url = `${d.appUrl.replace(/\/$/, "")}/accept-offer/${t.token}`;
      const emailStatus = body.data.sendEmail ? await queueEmail(tx, "offer", offer!.candidateId, { offerUrl: url }) : "not_requested";
      return { url, offer, emailStatus };
    });
    if (!out) return notFound(res);
    res.setHeader("Cache-Control", "no-store");
    res.json({ offer: view(out.offer!), acceptanceUrl: out.url, emailStatus: out.emailStatus });
  }));

  r.post("/:id/withdraw", h(async (req, res) => {
    const id = uuidSchema.safeParse(req.params.id);
    if (!id.success) return notFound(res);
    const ctx = ctxOf(req);
    const out = await withTenant(ctx, async (tx) => {
      const cur = await one(tx, id.data, ctx.accountId);
      if (!cur) return null;
      await tx.execute(sql`select app.withdraw_offer(${id.data}::uuid)`);
      return one(tx, id.data, ctx.accountId);
    });
    if (!out) return notFound(res);
    res.json(view(out));
  }));

  // ---- contract PDF (private "contracts" bucket) -----------------------------------------------------
  r.post("/:id/contract", upload.single("contract"), h(async (req, res) => {
    const id = uuidSchema.safeParse(req.params.id);
    if (!id.success) return notFound(res);
    const ctx = ctxOf(req);
    if (!req.file) return res.status(400).json({ message: "No file provided" });
    const v = await validateFile(req.file, req);
    if (!v.valid) return res.status(400).json({ message: v.error ?? "File validation failed" });
    const cur = await withTenant(ctx, (tx) => one(tx, id.data, ctx.accountId));
    if (!cur) return notFound(res);
    if (cur.status !== "draft") return res.status(409).json({ message: "A sent offer can no longer be edited" });
    if (cur.contractLink) return res.status(409).json({ message: "This offer already has a contract link. Remove it before uploading a file." });
    const path = `${ctx.accountId}/${randomUUID()}.pdf`;
    await d.contractStore.put(path, req.file.buffer);
    try {
      await withTenant(ctx, async (tx) => {
        await tx.update(offers).set({ contractPath: path }).where(and(eq(offers.id, id.data), eq(offers.accountId, ctx.accountId)));
        await audit(tx, "offer.contract_upload", "offer", id.data, {});
      });
    } catch (e) { await d.contractStore.remove(path).catch(() => {}); throw e; }
    if (cur.contractPath?.startsWith(`${ctx.accountId}/`)) await d.contractStore.remove(cur.contractPath).catch(() => {});
    res.status(201).json({ hasContract: true });
  }));

  r.get("/:id/contract", h(async (req, res) => {
    const id = uuidSchema.safeParse(req.params.id);
    if (!id.success) return notFound(res);
    const ctx = ctxOf(req);
    const o = await withTenant(ctx, (tx) => one(tx, id.data, ctx.accountId));
    if (!o?.contractPath || !o.contractPath.startsWith(`${ctx.accountId}/`)) return notFound(res);
    const url = await d.contractStore.signedUrl(o.contractPath, 60);
    if (!url) return res.status(503).json({ message: "Contract is temporarily unavailable" });
    await withTenant(ctx, (tx) => audit(tx, "offer.contract_view", "offer", o.id, {}));
    res.setHeader("Cache-Control", "no-store");
    res.json({ url, expiresInSeconds: 60 });
  }));

  return r;
}

// ---- public: the candidate's offer page (no login; the secret link is the credential) -----------------
export interface PublicOffersDeps { rateLimit: RequestHandler; contractStore: Pick<FileStore, "signedUrl"> }
const TOKEN_RE = /^[0-9a-f]{64}$/;

export function createPublicOffersRouter(d: PublicOffersDeps) {
  const r = Router();
  r.use((_req, res, next) => { res.setHeader("Cache-Control", "no-store"); res.setHeader("Referrer-Policy", "no-referrer"); next(); });

  type Peek = { account_id: string; company: string; job_title: string | null; candidate_name: string; offer_type: string; compensation_amount: string | null;
    compensation_currency: string | null; compensation_period: string | null; compensation_notes: string | null; start_date: string | null;
    expires_at: string; status: string; contract_path: string | null; contract_link: string | null };
  const peek = async (token: string) => (await withPublic((tx) => tx.execute(sql`select * from app.peek_offer(${token}::text)`))).rows[0] as Peek | undefined;

  r.get("/:token", d.rateLimit, h(async (req, res) => {
    const token = String(req.params.token);
    const o = TOKEN_RE.test(token) ? await peek(token) : undefined;
    if (!o) return res.status(404).json({ message: "This offer link is not valid" });
    res.json({
      status: o.status, company: o.company, jobTitle: o.job_title, candidateName: o.candidate_name, offerType: o.offer_type,
      compensation: { amount: o.compensation_amount, currency: o.compensation_currency, period: o.compensation_period, notes: o.compensation_notes },
      startDate: o.start_date, expiresAt: o.expires_at, hasContract: !!o.contract_path && o.status === "sent",
      contractLink: o.status === "sent" || o.status === "accepted" ? o.contract_link : null, // still shown after accepting, so a candidate who forgot to sign can go back to it
    });
  }));

  r.get("/:token/contract", d.rateLimit, h(async (req, res) => {
    const token = String(req.params.token);
    const o = TOKEN_RE.test(token) ? await peek(token) : undefined;
    if (!o || o.status !== "sent" || !o.contract_path || !o.contract_path.startsWith(`${o.account_id}/`)) return res.status(404).json({ message: "This offer link is not valid" });
    const url = await d.contractStore.signedUrl(o.contract_path, 300);
    if (!url) return res.status(503).json({ message: "The contract is temporarily unavailable" });
    res.json({ url, expiresInSeconds: 300 });
  }));

  r.post("/:token/respond", d.rateLimit, h(async (req, res) => {
    const token = String(req.params.token);
    const body = respondOfferSchema.safeParse(req.body);
    if (!TOKEN_RE.test(token)) return res.status(404).json({ message: "This offer link is not valid" });
    if (!body.success) return badRequest(res, body.error);
    const ok = await withPublic(async (tx) => {
      const fn = body.data.action === "accept" ? sql`select app.accept_offer(${token}::text) as ok` : sql`select app.decline_offer(${token}::text) as ok`;
      return ((await tx.execute(fn)).rows[0] as { ok: boolean }).ok;
    });
    // one answer for every failure (already answered, expired, withdrawn, unknown): the link reveals nothing
    if (!ok) return res.status(409).json({ message: "This offer can no longer be answered" });
    res.json({ success: true, message: body.data.action === "accept" ? "Offer accepted." : "Offer declined." });
  }));

  return r;
}
