import { Router, type RequestHandler } from "express";
import { and, desc, eq, ilike, or, sql } from "drizzle-orm";
import { candidates, formTemplates, jobs } from "../../shared/app-schema";
import { withTenant } from "../tenant/tenant";
import { requireRole } from "../auth2/authenticate";
import { audit, badRequest, ctxOf, h, notFound, uuidSchema } from "./http";
import { createFormTemplateSchema, updateFormTemplateSchema } from "./schemas";
import { z } from "zod";
import { rankOf } from "../auth2/types";

export interface FormTemplatesDeps { authenticate: RequestHandler; requireTenant: RequestHandler }

const CAN_EDIT = requireRole(5);
const CAN_DELETE = requireRole(3); // the database enforces the same limit in app.soft_delete

export function createFormTemplatesRouter(d: FormTemplatesDeps) {
  const r = Router();
  r.use(d.authenticate, d.requireTenant);

  r.get("/", h(async (req, res) => {
    const ctx = ctxOf(req);
    res.json(await withTenant(ctx, (tx) => tx.select().from(formTemplates).where(eq(formTemplates.accountId, ctx.accountId)).orderBy(desc(formTemplates.createdAt)).limit(500)));
  }));

  // must come before /:id
  r.get("/default", h(async (req, res) => {
    const ctx = ctxOf(req);
    const [t] = await withTenant(ctx, (tx) => tx.select().from(formTemplates).where(and(eq(formTemplates.accountId, ctx.accountId), eq(formTemplates.isDefault, true))));
    if (!t) return notFound(res);
    res.json(t);
  }));

  r.get("/:id", h(async (req, res) => {
    const id = uuidSchema.safeParse(req.params.id);
    if (!id.success) return notFound(res);
    const ctx = ctxOf(req);
    const [t] = await withTenant(ctx, (tx) => tx.select().from(formTemplates).where(and(eq(formTemplates.id, id.data), eq(formTemplates.accountId, ctx.accountId))));
    if (!t) return notFound(res);
    res.json(t);
  }));

  r.get("/:id/jobs", h(async (req, res) => {
    const id = uuidSchema.safeParse(req.params.id);
    if (!id.success) return notFound(res);
    const ctx = ctxOf(req);
    res.json(await withTenant(ctx, (tx) => tx.select({ id: jobs.id, jobNumber: jobs.jobNumber, title: jobs.title, status: jobs.status })
      .from(jobs).where(and(eq(jobs.formTemplateId, id.data), eq(jobs.accountId, ctx.accountId)))));
  }));

  r.get("/:id/responses", h(async (req, res) => {
    const id = uuidSchema.safeParse(req.params.id);
    if (!id.success) return notFound(res);
    const page = z.object({ limit: z.coerce.number().int().min(1).max(200).default(100), offset: z.coerce.number().int().min(0).max(10000).default(0), q: z.string().trim().max(100).optional() }).safeParse(req.query);
    if (!page.success) return badRequest(res, page.error);
    const ctx = ctxOf(req);
    const term = page.data.q ? `%${page.data.q.replace(/[\\%_]/g, "\\$&")}%` : undefined;
    const where = and(eq(jobs.formTemplateId, id.data), eq(candidates.accountId, ctx.accountId),
      term ? or(ilike(candidates.name, term), sql`${candidates.email}::text ilike ${term}`, ilike(jobs.title, term)) : undefined);
    res.json(await withTenant(ctx, async (tx) => {
      const items = await tx.select({
        id: candidates.id, name: candidates.name, email: candidates.email, jobId: candidates.jobId, jobTitle: jobs.title, status: candidates.status,
        createdAt: candidates.createdAt,
      }).from(candidates).innerJoin(jobs, and(eq(jobs.id, candidates.jobId), eq(jobs.accountId, candidates.accountId)))
        .where(where).orderBy(desc(candidates.createdAt), desc(candidates.id)).limit(page.data.limit).offset(page.data.offset);
      const [{ n }] = await tx.select({ n: sql<number>`count(*)::int` }).from(candidates).innerJoin(jobs, and(eq(jobs.id, candidates.jobId), eq(jobs.accountId, candidates.accountId))).where(where);
      return { items, total: n };
    }));
  }));

  r.post("/", CAN_EDIT, h(async (req, res) => {
    const body = createFormTemplateSchema.safeParse(req.body);
    if (!body.success) return badRequest(res, body.error);
    const ctx = ctxOf(req);
    const t = await withTenant(ctx, async (tx) => {
      if (body.data.isDefault) await tx.update(formTemplates).set({ isDefault: false }).where(and(eq(formTemplates.accountId, ctx.accountId), eq(formTemplates.isDefault, true)));
      const [row] = await tx.insert(formTemplates).values({ accountId: ctx.accountId, ...body.data, description: body.data.description ?? null }).returning();
      await audit(tx, "form_template.create", "form_template", row.id, { name: row.name });
      return row;
    });
    res.status(201).json(t);
  }));

  r.post("/:id/duplicate", CAN_EDIT, h(async (req, res) => {
    const id = uuidSchema.safeParse(req.params.id);
    if (!id.success) return notFound(res);
    const ctx = ctxOf(req);
    const t = await withTenant(ctx, async (tx) => {
      const [src] = await tx.select().from(formTemplates).where(and(eq(formTemplates.id, id.data), eq(formTemplates.accountId, ctx.accountId)));
      if (!src) return null;
      const [row] = await tx.insert(formTemplates).values({
        accountId: ctx.accountId, name: `${src.name} (Copy)`.slice(0, 200), description: src.description, fields: src.fields, settings: src.settings, isDefault: false,
      }).returning();
      await audit(tx, "form_template.duplicate", "form_template", row.id, { from: src.id });
      return row;
    });
    if (!t) return notFound(res);
    res.status(201).json(t);
  }));

  r.patch("/:id", CAN_EDIT, h(async (req, res) => {
    const id = uuidSchema.safeParse(req.params.id);
    if (!id.success) return notFound(res);
    const body = updateFormTemplateSchema.safeParse(req.body);
    if (!body.success) return badRequest(res, body.error);
    if (!Object.keys(body.data).length) return res.status(400).json({ message: "Nothing to update" });
    const ctx = ctxOf(req);
    const t = await withTenant(ctx, async (tx) => {
      if (rankOf(req.tenant!.role) > 4 && (body.data.fields || body.data.settings)) {
        const [live] = await tx.select({ id: jobs.id }).from(jobs).where(and(eq(jobs.formTemplateId, id.data), eq(jobs.accountId, ctx.accountId), eq(jobs.status, "active"))).limit(1);
        if (live) throw Object.assign(new Error("live form"), { code: "42501" }); // a form used by a published job needs director or above
      }
      if (body.data.isDefault) await tx.update(formTemplates).set({ isDefault: false }).where(and(eq(formTemplates.accountId, ctx.accountId), eq(formTemplates.isDefault, true), sql`${formTemplates.id} <> ${id.data}`));
      const [row] = await tx.update(formTemplates).set(body.data).where(and(eq(formTemplates.id, id.data), eq(formTemplates.accountId, ctx.accountId))).returning();
      if (row) await audit(tx, "form_template.update", "form_template", row.id, { fields: Object.keys(body.data) });
      return row;
    });
    if (!t) return notFound(res);
    res.json(t);
  }));

  r.delete("/:id", CAN_DELETE, h(async (req, res) => {
    const id = uuidSchema.safeParse(req.params.id);
    if (!id.success) return notFound(res);
    const ctx = ctxOf(req);
    const found = await withTenant(ctx, async (tx) => {
      const [cur] = await tx.select({ id: formTemplates.id }).from(formTemplates).where(and(eq(formTemplates.id, id.data), eq(formTemplates.accountId, ctx.accountId)));
      if (!cur) return false;
      await tx.execute(sql`select app.soft_delete('form_templates'::text, ${id.data}::uuid)`);
      return true;
    });
    if (!found) return notFound(res);
    res.status(204).end();
  }));

  return r;
}
