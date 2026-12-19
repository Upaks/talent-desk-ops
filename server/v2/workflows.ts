import { Router, type RequestHandler } from "express";
import { and, desc, eq, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import { workflows } from "../../shared/app-schema";
import { withTenant, type Tx } from "../tenant/tenant";
import { requireRole } from "../auth2/authenticate";
import { rankOf } from "../auth2/types";
import { audit, badRequest, ctxOf, h, notFound, uuidSchema } from "./http";
import { createWorkflowSchema, updateWorkflowSchema, WORKFLOW_EMAILS, WORKFLOW_STATUSES, WORKFLOW_TRIGGERS, MAX_STEPS, MAX_WAIT_MINUTES } from "../workflows/schema";

export interface WorkflowDeps { authenticate: RequestHandler; requireTenant: RequestHandler }

const hasEmailStep = (steps: Array<{ type: string }>) => steps.some((s) => s.type === "send_email");
/** The workflow sends mail as its creator, so the creator needs a working Gmail connection before it is switched on. */
const gmailReady = async (tx: Tx, accountId: string, userId: string) =>
  (await tx.execute(sql`select 1 from app.integrations where account_id = ${accountId}::uuid and user_id = ${userId}::uuid and provider = 'gmail' and status = 'connected' and is_enabled and coalesce(config->>'email', '') <> ''`)).rows.length > 0;

/** Automation: everyone in the workspace can look; admin, ceo and coo can change and run (also enforced by the database). */
export function createWorkflowsRouter(d: WorkflowDeps) {
  const r = Router();
  r.use(d.authenticate, d.requireTenant);
  r.use((_req, res, next) => { res.set("Cache-Control", "no-store"); next(); });
  const MANAGE = requireRole(3);

  r.get("/meta", h(async (_req, res) => {
    res.json({ triggers: WORKFLOW_TRIGGERS, actions: ["send_email", "notify_slack", "update_status", "wait", "condition"], emails: WORKFLOW_EMAILS, statuses: WORKFLOW_STATUSES, maxSteps: MAX_STEPS, maxWaitMinutes: MAX_WAIT_MINUTES });
  }));

  r.get("/", h(async (req, res) => {
    const ctx = ctxOf(req);
    const rows = await withTenant(ctx, (tx) => tx.select().from(workflows).where(and(eq(workflows.accountId, ctx.accountId), isNull(workflows.deletedAt))).orderBy(desc(workflows.createdAt)).limit(200));
    res.json(rows);
  }));

  r.post("/executions/:id/cancel", MANAGE, h(async (req, res) => {
    const id = uuidSchema.safeParse(req.params.id);
    if (!id.success) return notFound(res);
    const ctx = ctxOf(req);
    const ok = await withTenant(ctx, async (tx) => ((await tx.execute(sql`select app.cancel_workflow_execution(${id.data}::uuid) as ok`)).rows[0] as { ok: boolean }).ok);
    if (!ok) return res.status(409).json({ message: "That run is not running any more" });
    res.json({ cancelled: true });
  }));

  r.get("/:id", h(async (req, res) => {
    const id = uuidSchema.safeParse(req.params.id);
    if (!id.success) return notFound(res);
    const ctx = ctxOf(req);
    const w = await withTenant(ctx, async (tx) => (await tx.select().from(workflows).where(and(eq(workflows.id, id.data), eq(workflows.accountId, ctx.accountId), isNull(workflows.deletedAt))))[0]);
    if (!w) return notFound(res);
    res.json(w);
  }));

  r.post("/", MANAGE, h(async (req, res) => {
    const body = createWorkflowSchema.safeParse(req.body);
    if (!body.success) return badRequest(res, body.error);
    const ctx = ctxOf(req);
    const out = await withTenant(ctx, async (tx) => {
      if (body.data.isActive && hasEmailStep(body.data.steps) && !(await gmailReady(tx, ctx.accountId, ctx.userId))) return null;
      const [row] = await tx.insert(workflows).values({ accountId: ctx.accountId, name: body.data.name, description: body.data.description ?? null, isActive: body.data.isActive,
        triggerType: body.data.triggerType, triggerConfig: body.data.triggerConfig, steps: body.data.steps, createdBy: ctx.userId }).returning();
      await audit(tx, "workflow.create", "workflow", row.id, { active: row.isActive });
      return row;
    });
    if (!out) return res.status(400).json({ message: "Connect your Gmail first: a workflow that sends email sends it from its creator's Gmail", code: "gmail_required" });
    res.status(201).json(out);
  }));

  r.patch("/:id", MANAGE, h(async (req, res) => {
    const id = uuidSchema.safeParse(req.params.id);
    const body = updateWorkflowSchema.safeParse(req.body);
    if (!id.success) return notFound(res);
    if (!body.success) return badRequest(res, body.error);
    if (!Object.keys(body.data).length) return res.status(400).json({ message: "Nothing to update" });
    const ctx = ctxOf(req);
    const out = await withTenant(ctx, async (tx) => {
      const cur = (await tx.select().from(workflows).where(and(eq(workflows.id, id.data), eq(workflows.accountId, ctx.accountId), isNull(workflows.deletedAt))))[0];
      if (!cur) return { kind: "missing" as const };
      // the workflow sends mail as its creator: only the creator, or an admin or ceo, may change what it does
      const changesBehaviour = body.data.steps !== undefined || body.data.triggerType !== undefined || body.data.triggerConfig !== undefined || body.data.isActive === true;
      if (changesBehaviour && cur.createdBy !== ctx.userId && rankOf(req.tenant!.role) > 2) return { kind: "forbidden" as const };
      // a rename or description edit does not need the steps re-checked (older rows may hold steps the new rules would refuse)
      if (changesBehaviour || body.data.isActive !== undefined) {
        const merged = createWorkflowSchema.safeParse({ name: cur.name, description: cur.description, isActive: cur.isActive, triggerType: cur.triggerType, triggerConfig: cur.triggerConfig, steps: cur.steps, ...body.data });
        if (!merged.success) return { kind: "invalid" as const, error: merged.error };
        if (body.data.isActive !== false && merged.data.isActive && hasEmailStep(merged.data.steps) && (body.data.isActive === true || body.data.steps !== undefined)
            && !(await gmailReady(tx, ctx.accountId, cur.createdBy ?? ctx.userId))) return { kind: "gmail" as const };
      }
      const changedSteps = body.data.steps !== undefined || body.data.triggerType !== undefined || body.data.triggerConfig !== undefined;
      const [row] = await tx.update(workflows).set({ ...body.data, version: changedSteps ? cur.version + 1 : cur.version }).where(and(eq(workflows.id, id.data), eq(workflows.accountId, ctx.accountId))).returning();
      await audit(tx, "workflow.update", "workflow", id.data, { fields: Object.keys(body.data) });
      return { kind: "ok" as const, row };
    });
    if (out.kind === "missing") return notFound(res);
    if (out.kind === "invalid") return badRequest(res, out.error);
    if (out.kind === "forbidden") return res.status(403).json({ message: "Only the person who made this workflow, or an admin or CEO, can change what it does" });
    if (out.kind === "gmail") return res.status(400).json({ message: "The workflow's creator has no connected Gmail, so it cannot be switched on while it sends email", code: "gmail_required" });
    res.json(out.row);
  }));

  r.delete("/:id", MANAGE, h(async (req, res) => {
    const id = uuidSchema.safeParse(req.params.id);
    if (!id.success) return notFound(res);
    const ctx = ctxOf(req);
    const found = await withTenant(ctx, async (tx) => {
      if (!(await tx.select({ id: workflows.id }).from(workflows).where(and(eq(workflows.id, id.data), eq(workflows.accountId, ctx.accountId), isNull(workflows.deletedAt)))).length) return false;
      await tx.execute(sql`select app.soft_delete('workflows'::text, ${id.data}::uuid)`);
      return true;
    });
    if (!found) return notFound(res);
    res.status(204).end();
  }));

  r.post("/:id/run", MANAGE, h(async (req, res) => {
    const id = uuidSchema.safeParse(req.params.id);
    const body = z.object({ candidateId: z.string().uuid() }).strict().safeParse(req.body);
    if (!id.success) return notFound(res);
    if (!body.success) return badRequest(res, body.error);
    const ctx = ctxOf(req);
    const ok = await withTenant(ctx, async (tx) => ((await tx.execute(sql`select app.run_workflow(${id.data}::uuid, ${body.data.candidateId}::uuid) as ok`)).rows[0] as { ok: boolean }).ok);
    if (!ok) return res.status(409).json({ message: "This workflow cannot run for that candidate right now (it must be switched on, set to manual, and not already running for them)" });
    res.status(202).json({ started: true });
  }));

  r.get("/:id/executions", h(async (req, res) => {
    const id = uuidSchema.safeParse(req.params.id);
    if (!id.success) return notFound(res);
    const ctx = ctxOf(req);
    const rows = await withTenant(ctx, async (tx) => (await tx.execute(sql`
      select e.id, e.status, e.trigger_entity_type as "triggerEntityType", e.trigger_entity_id as "triggerEntityId", e.error_message as "errorMessage",
             e.started_at as "startedAt", e.completed_at as "completedAt", e.next_run_at as "nextRunAt", e.step_index as "stepIndex",
             coalesce((select jsonb_agg(jsonb_build_object('index', s.step_index, 'type', s.action_type, 'status', s.status, 'note', s.result->>'note') order by s.step_index)
                         from app.workflow_execution_steps s where s.execution_id = e.id and s.account_id = e.account_id), '[]'::jsonb) as steps
        from app.workflow_executions e where e.workflow_id = ${id.data}::uuid and e.account_id = ${ctx.accountId}::uuid order by e.started_at desc limit 50`)).rows);
    res.json(rows);
  }));
  return r;
}

/** Is the background worker alive and keeping up? (admin, ceo, coo) */
export function createSystemRouter(d: WorkflowDeps) {
  const r = Router();
  r.use(d.authenticate, d.requireTenant, requireRole(3));
  r.use((_req, res, next) => { res.set("Cache-Control", "no-store"); next(); });
  r.get("/worker", h(async (req, res) => {
    const ctx = ctxOf(req);
    const s = await withTenant(ctx, async (tx) => (await tx.execute(sql`select beat_at, pending::int, dead::int, oldest_pending_minutes, overdue_runs::int from app.worker_status()`)).rows[0] as { beat_at: string | Date | null; pending: number; dead: number; oldest_pending_minutes: number | null; overdue_runs: number });
    const last = s.beat_at ? new Date(s.beat_at) : null;
    res.json({ alive: !!last && Date.now() - last.getTime() < 2 * 60_000, lastSeen: last?.toISOString() ?? null, waitingMessages: s.pending, failedMessages: s.dead, oldestWaitingMinutes: s.oldest_pending_minutes, overdueWorkflowRuns: s.overdue_runs });
  }));
  return r;
}
