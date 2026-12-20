import { Router, type RequestHandler } from "express";
import { and, desc, eq, sql } from "drizzle-orm";
import { jobs, jobPlatforms } from "../../shared/app-schema";
import { withTenant } from "../tenant/tenant";
import { requireRole } from "../auth2/authenticate";
import { rankOf } from "../auth2/types";
import { audit, badRequest, ctxOf, h, notFound, uuidSchema } from "./http";
import { createJobSchema, updateJobSchema } from "./schemas";
import { aiFailure } from "../ai/resume-ai";
import { JOB_STATUSES } from "../../shared/app-constants";

export interface JobsDeps {
  authenticate: RequestHandler;
  requireTenant: RequestHandler;
  /** Optional AI helper: returns a draft description (and maybe a better title), or null when AI is not available. Failures fall back to a plain template. */
  describe?: (ctx: { userId: string; accountId: string }, j: { title: string; skills?: string; teamContext?: string; department?: string; employmentType?: string | null }) => Promise<{ description: string; suggestedTitle?: string } | null>;
}

// who may do what (the database enforces the publish/close rule and deletes as well)
const AI_DRAFT_DEADLINE_MS = 40_000;
class DeadlineError extends Error {}
/** Resolves with the promise, or rejects with DeadlineError once `ms` have passed (the late answer is ignored). */
async function withDeadline<T>(p: Promise<T> | undefined, ms: number): Promise<T | undefined> {
  if (!p) return undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([p, new Promise<never>((_, rej) => { timer = setTimeout(() => rej(new DeadlineError()), ms); })]);
  } finally { if (timer) clearTimeout(timer); p.catch(() => {}); }
}

const CAN_EDIT = requireRole(5);   // admin..projectManager
const CAN_PUBLISH = requireRole(4); // admin..director

export function createJobsRouter(d: JobsDeps) {
  const r = Router();
  r.use(d.authenticate, d.requireTenant);

  r.get("/", h(async (req, res) => {
    const ctx = ctxOf(req);
    const status = typeof req.query.status === "string" && (JOB_STATUSES as readonly string[]).includes(req.query.status) ? req.query.status : undefined;
    const rows = await withTenant(ctx, (tx) => tx.select({
      job: jobs,
      candidateCount: sql<number>`(select count(*)::int from app.candidates c where c.job_id = "jobs"."id" and c.deleted_at is null)`,
    }).from(jobs)
      .where(and(eq(jobs.accountId, ctx.accountId), status ? eq(jobs.status, status) : undefined))
      .orderBy(desc(jobs.createdAt)).limit(500));
    res.json(rows.map((x) => ({ ...x.job, candidateCount: x.candidateCount })));
  }));

  r.post("/", CAN_EDIT, h(async (req, res) => {
    const body = createJobSchema.safeParse(req.body);
    if (!body.success) return badRequest(res, body.error);
    const ctx = ctxOf(req);
    const { generateDescription, ...v } = body.data;
    let description = v.description ?? null;
    let suggestedTitle: string | null = null;
    let draftedBy: "ai" | "basic" | undefined;
    let aiHint: string | undefined;
    if (!description && generateDescription) {
      try {
        // never hold the request open past a typical proxy timeout: a slow AI answer falls back to the plain template
        const g = await withDeadline(d.describe?.(ctx, { title: v.title, skills: v.skills?.join(", "), teamContext: v.teamContext ?? undefined, department: v.department ?? undefined, employmentType: v.employmentType ?? null }), AI_DRAFT_DEADLINE_MS);
        if (g) { description = g.description; suggestedTitle = g.suggestedTitle ?? null; draftedBy = "ai"; }
      } catch (e) {
        if (e instanceof DeadlineError) { console.error("job description draft failed: no answer within", AI_DRAFT_DEADLINE_MS / 1000, "seconds"); aiHint = "The AI took too long to answer, so a basic description was used. You can edit it or try again."; }
        else { const f = aiFailure(e); console.error("job description draft failed:", f.log); aiHint = f.hint; }
        // fall through to the plain template
      }
      draftedBy ??= "basic";
      description ??= `# ${v.title}\n\nWe are looking for a talented ${v.title} to join our team.`;
    }
    const job = await withTenant(ctx, async (tx) => {
      const [row] = await tx.insert(jobs).values({
        accountId: ctx.accountId, jobNumber: 0, // job_number is assigned by a database trigger
        title: v.title, description, suggestedTitle, employmentType: v.employmentType ?? null, department: v.department ?? null,
        urgency: v.urgency ?? null, skills: v.skills ?? [], teamContext: v.teamContext ?? null, status: v.status,
        hipeopleLink: v.hipeopleLink ?? null, formTemplateId: v.formTemplateId ?? null,
        submittedBy: ctx.userId,
      }).returning();
      await audit(tx, "job.create", "job", row.id, { title: row.title });
      return row;
    });
    res.status(201).json(draftedBy ? { ...job, draftedBy, ...(aiHint ? { aiHint } : {}) } : job);
  }));

  r.get("/:id", h(async (req, res) => {
    const id = uuidSchema.safeParse(req.params.id);
    if (!id.success) return notFound(res);
    const ctx = ctxOf(req);
    const [job] = await withTenant(ctx, (tx) => tx.select().from(jobs).where(and(eq(jobs.id, id.data), eq(jobs.accountId, ctx.accountId))));
    if (!job) return notFound(res);
    res.json(job);
  }));

  r.patch("/:id", CAN_EDIT, h(async (req, res) => {
    const id = uuidSchema.safeParse(req.params.id);
    const body = updateJobSchema.safeParse(req.body);
    if (!id.success) return notFound(res);
    if (!body.success) return badRequest(res, body.error);
    const { expressReview: _unused, ...patch } = body.data; // Express review was removed: an older open page may still send it
    const ctx = ctxOf(req);
    if (!Object.keys(patch).length) {
      if (_unused === undefined) return res.status(400).json({ message: "Nothing to update" });
      // an older open page that only sent the removed setting: nothing to change, nothing wrong
      const [same] = await withTenant(ctx, (tx) => tx.select().from(jobs).where(and(eq(jobs.id, id.data), eq(jobs.accountId, ctx.accountId))));
      return same ? res.json(same) : notFound(res);
    }
    const job = await withTenant(ctx, async (tx) => {
      const [row] = await tx.update(jobs).set(patch).where(and(eq(jobs.id, id.data), eq(jobs.accountId, ctx.accountId))).returning();
      if (row) await audit(tx, "job.update", "job", row.id, { fields: Object.keys(patch) });
      return row;
    });
    if (!job) return notFound(res);
    res.json(job);
  }));

  async function setStatus(req: Parameters<RequestHandler>[0], res: Parameters<RequestHandler>[1], from: string[], to: "active" | "closed", action: string) {
    const id = uuidSchema.safeParse(req.params.id);
    if (!id.success) return notFound(res);
    const ctx = ctxOf(req);
    const out = await withTenant(ctx, async (tx) => {
      const [cur] = await tx.select().from(jobs).where(and(eq(jobs.id, id.data), eq(jobs.accountId, ctx.accountId)));
      if (!cur) return { kind: "missing" as const };
      if (cur.status === to) return { kind: "ok" as const, job: cur }; // idempotent
      if (!from.includes(cur.status)) return { kind: "conflict" as const };
      const [row] = await tx.update(jobs).set({ status: to }).where(and(eq(jobs.id, id.data), eq(jobs.accountId, ctx.accountId))).returning();
      await audit(tx, action, "job", row.id, { from: cur.status });
      return { kind: "ok" as const, job: row };
    });
    if (out.kind === "missing") return notFound(res);
    if (out.kind === "conflict") return res.status(409).json({ message: `A job cannot move to ${to} from its current state` });
    res.json(out.job);
  }
  r.post("/:id/approve", CAN_PUBLISH, h((req, res) => setStatus(req, res, ["draft", "review", "closed"], "active", "job.publish")));
  r.post("/:id/close", CAN_PUBLISH, h((req, res) => setStatus(req, res, ["active"], "closed", "job.close")));

  r.delete("/:id", CAN_EDIT, h(async (req, res) => {
    const id = uuidSchema.safeParse(req.params.id);
    if (!id.success) return notFound(res);
    const ctx = ctxOf(req);
    const found = await withTenant(ctx, async (tx) => {
      const [cur] = await tx.select({ id: jobs.id }).from(jobs).where(and(eq(jobs.id, id.data), eq(jobs.accountId, ctx.accountId)));
      if (!cur) return false;
      await tx.execute(sql`select app.soft_delete('jobs'::text, ${id.data}::uuid)`);
      return true;
    });
    if (!found) return notFound(res);
    res.status(204).end();
  }));

  r.get("/:id/platforms", h(async (req, res) => {
    const id = uuidSchema.safeParse(req.params.id);
    if (!id.success) return notFound(res);
    const ctx = ctxOf(req);
    res.json(await withTenant(ctx, (tx) => tx.select().from(jobPlatforms).where(and(eq(jobPlatforms.jobId, id.data), eq(jobPlatforms.accountId, ctx.accountId)))));
  }));

  return r;
}
