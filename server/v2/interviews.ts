import { Router, type RequestHandler } from "express";
import { randomUUID } from "node:crypto";
import { and, desc, eq, gte, inArray, lte, sql } from "drizzle-orm";
import { z } from "zod";
import { candidates, evaluations, evaluationScores, interviews, profiles } from "../../shared/app-schema";
import { withTenant, type Tx } from "../tenant/tenant";
import { requireRole } from "../auth2/authenticate";
import { rankOf } from "../auth2/types";
import { audit, badRequest, ctxOf, h, notFound, uuidSchema } from "./http";
import { createInterviewSchema, evaluationSchema, updateInterviewSchema } from "./schemas";
import { INTERVIEW_STATUSES } from "../../shared/app-constants";

export interface InterviewsDeps { authenticate: RequestHandler; requireTenant: RequestHandler }

const CAN_SCHEDULE = requireRole(5);
/** Thrown inside the transaction to undo the interview and the stage change together. */
class ConfirmationRefused extends Error { constructor(readonly why: "no_gmail" | "too_many") { super(why); } }
const CLOSED_FOR_INTERVIEWS = ["rejected", "talent_pool", "offer_sent", "offer_accepted"]; // decided: schedule nothing new

/** Queue the confirmation email from the scheduler's own Gmail. Throws ConfirmationRefused (and so undoes the whole save) when it cannot be queued. */
async function queueConfirmation(tx: Tx, ctx: { accountId: string; userId: string }, row: { id: string; candidateId: string; scheduledAt: Date | null }, link: string | null | undefined, timeZone?: string) {
  if (!row.scheduledAt) return;
  const gm = (await tx.execute(sql`select 1 from app.integrations where account_id = ${ctx.accountId}::uuid and user_id = ${ctx.userId}::uuid
      and provider = 'gmail' and status = 'connected' and is_enabled and coalesce(config->>'email', '') <> ''`)).rows[0];
  if (!gm) throw new ConfirmationRefused("no_gmail");
  // one at a time per candidate, so parallel requests cannot all pass the count below
  await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${ctx.accountId + ":" + row.candidateId}, 0))`);
  // and a per-sender ceiling, so one person's Gmail cannot be turned into a mail cannon across many candidates
  const mine = (await tx.execute(sql`select count(*)::int as n from app.outbox where account_id = ${ctx.accountId}::uuid and type = 'email'
      and payload->>'senderUserId' = ${ctx.userId}::text and created_at > now() - interval '1 hour'`)).rows[0] as { n: number };
  if (mine.n >= 40) throw new ConfirmationRefused("too_many");
  // at most 3 confirmations per candidate per hour (a loop of saves must not become a mail bomb from someone's Gmail)
  const recent = (await tx.execute(sql`select count(*)::int as n from app.outbox where account_id = ${ctx.accountId}::uuid and type = 'email'
      and payload->>'template' = 'interview_confirmation' and payload->>'candidateId' = ${row.candidateId}::text and created_at > now() - interval '1 hour'`)).rows[0] as { n: number };
  if (recent.n >= 3) throw new ConfirmationRefused("too_many");
  // the call link is the one the scheduler sent with this very request (what they saw on screen), never one read back from the interview,
  // which an assigned interviewer may have edited
  const payload = JSON.stringify({ template: "interview_confirmation", candidateId: row.candidateId, interviewId: row.id, senderUserId: ctx.userId, ...(timeZone ? { timeZone } : {}), ...(link ? { meetingLink: link } : {}) });
  // an older confirmation for this interview that is still waiting is skipped by the worker once this newer one exists (so one email goes out)
  await tx.execute(sql`insert into app.outbox (account_id, type, payload, dedupe_key) values (${ctx.accountId}::uuid, 'email', ${payload}::jsonb, ${"interview_confirmation:" + row.id + ":" + randomUUID()}::text)`);
}

/** After a cancellation: if nothing else is scheduled, step the candidate back to the stage before scheduling. */
async function rollbackCandidateStage(tx: Tx, accountId: string, candidateId: string) {
  const [c] = await tx.select({ status: candidates.status }).from(candidates).where(and(eq(candidates.id, candidateId), eq(candidates.accountId, accountId)));
  if (!c || (c.status !== "interview_1_scheduled" && c.status !== "interview_2_scheduled")) return;
  const [other] = await tx.select({ id: interviews.id }).from(interviews).where(and(eq(interviews.candidateId, candidateId), eq(interviews.accountId, accountId), eq(interviews.status, "scheduled"))).limit(1);
  if (other) return;
  await tx.update(candidates).set({ status: c.status === "interview_1_scheduled" ? "interview_1_sent" : "interview_1_completed" }).where(and(eq(candidates.id, candidateId), eq(candidates.accountId, accountId)));
}

/** Keeps the candidate's pipeline stage in step with interview events (never touches decision stages). */
async function syncCandidateStage(tx: Tx, accountId: string, candidateId: string, event: "scheduled" | "completed") {
  const [c] = await tx.select({ status: candidates.status }).from(candidates).where(and(eq(candidates.id, candidateId), eq(candidates.accountId, accountId)));
  if (!c || CLOSED_FOR_INTERVIEWS.includes(c.status)) return;
  const second = ["interview_1_completed", "interview_2_scheduled", "interview_2_completed"].includes(c.status);
  const next = event === "scheduled"
    ? (second ? "interview_2_scheduled" : "interview_1_scheduled")
    : c.status === "interview_2_scheduled" ? "interview_2_completed" : c.status === "interview_1_scheduled" ? "interview_1_completed" : null;
  if (next && next !== c.status) await tx.update(candidates).set({ status: next }).where(and(eq(candidates.id, candidateId), eq(candidates.accountId, accountId)));
}

/** Notes can carry feedback, so only schedulers and the assigned interviewer see them (keeps evaluations blind). */
function hideNotes<T extends { notes: string | null; videoUrl?: string | null; interviewerId: string | null }>(row: T, userId: string, rank: number): T {
  // meeting links can carry passcodes, so they follow the same rule as notes
  return rank <= 5 || row.interviewerId === userId ? row : { ...row, notes: null, ...("videoUrl" in row ? { videoUrl: null } : {}) };
}

export function createInterviewsRouter(d: InterviewsDeps) {
  const r = Router();
  r.use(d.authenticate, d.requireTenant);

  const one = async (tx: Tx, id: string, accountId: string) =>
    (await tx.select().from(interviews).where(and(eq(interviews.id, id), eq(interviews.accountId, accountId))))[0];

  r.get("/", h(async (req, res) => {
    const q = z.object({
      candidateId: z.string().uuid().optional(), interviewerId: z.string().uuid().optional(), status: z.enum(INTERVIEW_STATUSES).optional(),
      from: z.coerce.date().optional(), to: z.coerce.date().optional(), mine: z.enum(["true", "false"]).optional(),
      limit: z.coerce.number().int().min(1).max(200).default(100), offset: z.coerce.number().int().min(0).max(10_000).default(0),
    }).safeParse(req.query);
    if (!q.success) return badRequest(res, q.error);
    const ctx = ctxOf(req);
    const rows = await withTenant(ctx, (tx) => tx.select({
      id: interviews.id, candidateId: interviews.candidateId, candidateName: candidates.name, interviewerId: interviews.interviewerId,
      interviewerName: profiles.fullName, type: interviews.type, status: interviews.status, scheduledAt: interviews.scheduledAt,
      conductedAt: interviews.conductedAt, videoUrl: interviews.videoUrl, notes: interviews.notes, createdAt: interviews.createdAt,
    }).from(interviews)
      .innerJoin(candidates, and(eq(candidates.id, interviews.candidateId), eq(candidates.accountId, interviews.accountId)))
      .leftJoin(profiles, eq(profiles.id, interviews.interviewerId))
      .where(and(eq(interviews.accountId, ctx.accountId),
        q.data.candidateId ? eq(interviews.candidateId, q.data.candidateId) : undefined,
        q.data.interviewerId ? eq(interviews.interviewerId, q.data.interviewerId) : undefined,
        q.data.mine === "true" ? eq(interviews.interviewerId, ctx.userId) : undefined,
        q.data.status ? eq(interviews.status, q.data.status) : undefined,
        q.data.from ? gte(interviews.scheduledAt, q.data.from) : undefined, q.data.to ? lte(interviews.scheduledAt, q.data.to) : undefined))
      .orderBy(desc(interviews.scheduledAt), desc(interviews.createdAt)).limit(q.data.limit).offset(q.data.offset));
    res.json(rows.map((x) => hideNotes(x, ctx.userId, rankOf(req.tenant!.role))));
  }));

  r.post("/", CAN_SCHEDULE, h(async (req, res) => {
    const body = createInterviewSchema.safeParse(req.body);
    if (!body.success) return badRequest(res, body.error);
    const ctx = ctxOf(req);
    const notify = body.data.notifyCandidate === true;
    if (notify && body.data.scheduledAt && body.data.scheduledAt.getTime() < Date.now() - 5 * 60_000) return res.status(400).json({ message: "A confirmation cannot be emailed for a time that has already passed." });
    const out = await withTenant(ctx, async (tx) => {
      const [cand] = await tx.select({ id: candidates.id, status: candidates.status }).from(candidates).where(and(eq(candidates.id, body.data.candidateId), eq(candidates.accountId, ctx.accountId)));
      if (!cand) return { kind: "missing" as const };
      if (CLOSED_FOR_INTERVIEWS.includes(cand.status)) return { kind: "closed" as const };
      const [row] = await tx.insert(interviews).values({
        accountId: ctx.accountId, candidateId: cand.id, interviewerId: body.data.interviewerId ?? ctx.userId, type: body.data.type,
        status: body.data.scheduledAt ? "scheduled" : "pending", scheduledAt: body.data.scheduledAt ?? null,
        videoUrl: body.data.videoUrl ?? null, notes: body.data.notes ?? null,
      }).returning();
      if (row.status === "scheduled") await syncCandidateStage(tx, ctx.accountId, cand.id, "scheduled");
      await audit(tx, "interview.create", "interview", row.id, { candidateId: cand.id });
      let emailStatus = "not_requested";
      if (notify && row.scheduledAt) {
        await queueConfirmation(tx, ctx, row, body.data.videoUrl, body.data.timeZone);
        emailStatus = "queued";
      }
      return { kind: "ok" as const, row, emailStatus };
    }).catch((e) => { if (e instanceof ConfirmationRefused) return e.why === "too_many" ? { kind: "too_many" as const } : { kind: "no_gmail" as const }; if ((e?.code ?? e?.cause?.code) === "23505") return { kind: "double_booked" as const }; throw e; });
    if (out.kind === "missing") return notFound(res);
    if (out.kind === "closed") return res.status(409).json({ message: "This candidate's stage does not allow new interviews" });
    if (out.kind === "double_booked") return res.status(409).json({ message: "That interviewer already has an interview at this time. Pick another time or interviewer." });
    if (out.kind === "too_many") return res.status(429).json({ message: "Nothing was saved: this candidate was already sent several confirmations in the last hour. Wait a while, or save without emailing." });
    if (out.kind === "no_gmail") return res.status(409).json({ message: "Nothing was saved: your Gmail is not connected, so the confirmation email could not be sent. Connect Gmail in Integrations, or save without emailing the candidate.", emailStatus: "gmail_not_connected" });
    res.status(201).json({ ...out.row, emailStatus: out.emailStatus });
  }));

  r.get("/:id", h(async (req, res) => {
    const id = uuidSchema.safeParse(req.params.id);
    if (!id.success) return notFound(res);
    const ctx = ctxOf(req);
    const row = await withTenant(ctx, async (tx) => {
      const r0 = await one(tx, id.data, ctx.accountId);
      if (!r0) return undefined;
      // the list joins the interviewer's name in; do the same here so the detail page can show it
      const who = r0.interviewerId ? (await tx.select({ n: profiles.fullName }).from(profiles).where(eq(profiles.id, r0.interviewerId)))[0] : undefined;
      return { ...r0, interviewerName: who?.n ?? null };
    });
    if (!row) return notFound(res);
    res.json(hideNotes(row, ctx.userId, rankOf(req.tenant!.role)));
  }));

  r.patch("/:id", h(async (req, res) => {
    const id = uuidSchema.safeParse(req.params.id);
    const body = updateInterviewSchema.safeParse(req.body);
    if (!id.success) return notFound(res);
    if (!body.success) return badRequest(res, body.error);
    if (!Object.keys(body.data).length) return res.status(400).json({ message: "Nothing to update" });
    const ctx = ctxOf(req);
    const out = await withTenant(ctx, async (tx) => {
      const cur = await one(tx, id.data, ctx.accountId);
      if (!cur) return { kind: "missing" as const };
      // reassigning or rescheduling is for schedulers; the interviewer may keep notes / video link / outcome of their own interview
      const rank = rankOf(req.tenant!.role);
      const touchesPlan = body.data.interviewerId !== undefined || body.data.scheduledAt !== undefined || body.data.type !== undefined;
      if (rank > 5 && (touchesPlan || body.data.status !== undefined)) return { kind: "forbidden" as const };
      if ((cur.status === "completed" || cur.status === "cancelled") && body.data.status && body.data.status !== cur.status) return { kind: "conflict" as const };
      if ((body.data.status as string | undefined) === "completed") return { kind: "usecomplete" as const }; // completion goes through /complete or an evaluation
      const { notifyCandidate, timeZone, ...fields } = body.data;
      const set: Record<string, unknown> = { ...fields };
      if (notifyCandidate) {
        if (rank > 5) return { kind: "forbidden" as const };
        const t = body.data.scheduledAt ?? cur.scheduledAt, st = body.data.status ?? cur.status;
        if (st !== "scheduled" || !t) return { kind: "bad_notify" as const };
        if (t.getTime() < Date.now() - 5 * 60_000) return { kind: "past" as const };
        const [cs] = await tx.select({ status: candidates.status }).from(candidates).where(and(eq(candidates.id, cur.candidateId), eq(candidates.accountId, ctx.accountId)));
        if (!cs || CLOSED_FOR_INTERVIEWS.includes(cs.status)) return { kind: "closed" as const }; // a decided candidate is not sent interview times
      }
      if (body.data.status === "completed") set.conductedAt = cur.conductedAt ?? new Date();
      if (body.data.status === "scheduled" && !(body.data.scheduledAt ?? cur.scheduledAt)) return { kind: "bad" as const };
      if (body.data.scheduledAt === null && (body.data.status ?? cur.status) === "scheduled") return { kind: "bad" as const };
      // "just email the time again" has nothing to change in the interview itself
      const row = Object.keys(set).length ? (await tx.update(interviews).set(set).where(and(eq(interviews.id, id.data), eq(interviews.accountId, ctx.accountId))).returning())[0] : cur;
      if (!row) return { kind: "forbidden" as const }; // row security hid it from this role
      if (row.status === "scheduled" && cur.status !== "scheduled") await syncCandidateStage(tx, ctx.accountId, row.candidateId, "scheduled");
      if (row.status === "cancelled" && cur.status !== "cancelled") await rollbackCandidateStage(tx, ctx.accountId, row.candidateId);
      await audit(tx, "interview.update", "interview", row.id, { fields: Object.keys(fields) });
      let emailStatus = "not_requested";
      if (notifyCandidate) { await queueConfirmation(tx, ctx, row, body.data.videoUrl, timeZone); emailStatus = "queued"; }
      return { kind: "ok" as const, row, emailStatus };
    }).catch((e) => {
      if (e instanceof ConfirmationRefused) return e.why === "too_many" ? { kind: "too_many" as const } : { kind: "no_gmail" as const };
      if ((e?.code ?? e?.cause?.code) === "23505") return { kind: "double_booked" as const };
      throw e;
    });
    if (out.kind === "missing") return notFound(res);
    if (out.kind === "forbidden") return res.status(403).json({ message: "Forbidden" });
    if (out.kind === "conflict") return res.status(409).json({ message: "A completed or cancelled interview cannot change status" });
    if (out.kind === "usecomplete") return res.status(400).json({ message: "Use the complete action or submit an evaluation" });
    if (out.kind === "bad") return res.status(400).json({ message: "A scheduled interview needs a date" });
    if (out.kind === "closed") return res.status(409).json({ message: "This candidate has been decided, so no interview time can be emailed to them." });
    if (out.kind === "bad_notify") return res.status(400).json({ message: "A confirmation can only be emailed for a scheduled interview with a date and time" });
    if (out.kind === "past") return res.status(400).json({ message: "A confirmation cannot be emailed for a time that has already passed." });
    if (out.kind === "double_booked") return res.status(409).json({ message: "That interviewer already has an interview at this time. Pick another time or interviewer." });
    if (out.kind === "too_many") return res.status(429).json({ message: "Nothing was saved: this candidate was already sent several confirmations in the last hour. Wait a while, or save without emailing." });
    if (out.kind === "no_gmail") return res.status(409).json({ message: "Nothing was saved: your Gmail is not connected, so the confirmation email could not be sent. Connect Gmail in Integrations, or save without emailing the candidate.", emailStatus: "gmail_not_connected" });
    res.json({ ...out.row, emailStatus: out.emailStatus });
  }));

  r.post("/:id/complete", h(async (req, res) => {
    const id = uuidSchema.safeParse(req.params.id);
    if (!id.success) return notFound(res);
    const ctx = ctxOf(req);
    const row = await withTenant(ctx, async (tx) => {
      const cur = await one(tx, id.data, ctx.accountId);
      if (!cur) return null;
      if (cur.status === "completed") return cur;
      const [u] = await tx.update(interviews).set({ status: "completed", conductedAt: new Date() }).where(and(eq(interviews.id, id.data), eq(interviews.accountId, ctx.accountId), inArray(interviews.status, ["pending", "scheduled"]))).returning();
      if (!u) return rankOf(req.tenant!.role) > 5 && cur.interviewerId !== ctx.userId ? "forbidden" as const : undefined;
      await syncCandidateStage(tx, ctx.accountId, u.candidateId, "completed");
      await audit(tx, "interview.complete", "interview", u.id, {});
      return u;
    });
    if (row === null) return notFound(res);
    if (row === "forbidden") return res.status(403).json({ message: "Forbidden" });
    if (row === undefined) return res.status(409).json({ message: "This interview cannot be completed" });
    res.json(row);
  }));

  // "Delete" = cancel: interviews are history and are never removed through the API.
  r.delete("/:id", CAN_SCHEDULE, h(async (req, res) => {
    const id = uuidSchema.safeParse(req.params.id);
    if (!id.success) return notFound(res);
    const ctx = ctxOf(req);
    const found = await withTenant(ctx, async (tx) => {
      const cur = await one(tx, id.data, ctx.accountId);
      if (!cur) return false;
      if (cur.status === "pending" || cur.status === "scheduled") {
        await tx.update(interviews).set({ status: "cancelled" }).where(and(eq(interviews.id, id.data), eq(interviews.accountId, ctx.accountId)));
        await rollbackCandidateStage(tx, ctx.accountId, cur.candidateId);
        await audit(tx, "interview.cancel", "interview", id.data, {});
      }
      return true;
    });
    if (!found) return notFound(res);
    res.status(204).end();
  }));

  // ---- evaluations ---------------------------------------------------------------------------------
  const withScores = async (tx: Tx, accountId: string, rows: Array<{ id: string }>) => {
    const ids = rows.map((x) => x.id);
    const scores = ids.length ? await tx.select().from(evaluationScores).where(and(eq(evaluationScores.accountId, accountId), inArray(evaluationScores.evaluationId, ids))) : [];
    return (e: { id: string }) => Object.fromEntries(scores.filter((s) => s.evaluationId === e.id).map((s) => [s.criterion, { score: s.score, comment: s.comment }]));
  };

  r.put("/:id/evaluation", h(async (req, res) => {
    const id = uuidSchema.safeParse(req.params.id);
    const body = evaluationSchema.safeParse(req.body);
    if (!id.success) return notFound(res);
    if (!body.success) return badRequest(res, body.error);
    const ctx = ctxOf(req);
    const out = await withTenant(ctx, async (tx) => {
      const iv = await one(tx, id.data, ctx.accountId);
      if (!iv) return null;
      if (iv.status === "cancelled") return "cancelled" as const;
      const v = { overallRating: body.data.overallRating, overallComments: body.data.overallComments ?? null };
      // the database only lets the assigned interviewer (or a director and above) create it, and always as themselves
      const [ev] = await tx.insert(evaluations).values({ accountId: ctx.accountId, interviewId: iv.id, evaluatorId: ctx.userId, ...v })
        .onConflictDoUpdate({ target: [evaluations.interviewId, evaluations.evaluatorId], set: v }).returning();
      await tx.delete(evaluationScores).where(and(eq(evaluationScores.evaluationId, ev.id), eq(evaluationScores.accountId, ctx.accountId)));
      const entries = Object.entries(body.data.scores);
      if (entries.length) await tx.insert(evaluationScores).values(entries.map(([criterion, s]) => ({ accountId: ctx.accountId, evaluationId: ev.id, criterion, score: s.score, comment: s.comment ?? null })));
      if (iv.status === "pending" || iv.status === "scheduled") await syncCandidateStage(tx, ctx.accountId, iv.candidateId, "completed"); // the database marks the interview completed
      await audit(tx, "evaluation.submit", "evaluation", ev.id, { interviewId: iv.id, rating: v.overallRating });
      return { ...ev, scores: body.data.scores };
    });
    if (!out) return notFound(res);
    if (out === "cancelled") return res.status(409).json({ message: "A cancelled interview cannot be evaluated" });
    res.json(out);
  }));

  // Blind by default: you see colleagues' evaluations only after submitting your own (directors and above always can).
  r.get("/:id/evaluations", h(async (req, res) => {
    const id = uuidSchema.safeParse(req.params.id);
    if (!id.success) return notFound(res);
    const ctx = ctxOf(req);
    const out = await withTenant(ctx, async (tx) => {
      const iv = await one(tx, id.data, ctx.accountId);
      if (!iv) return null;
      const all = await tx.select({ id: evaluations.id, evaluatorId: evaluations.evaluatorId, evaluatorName: profiles.fullName, overallRating: evaluations.overallRating, overallComments: evaluations.overallComments, createdAt: evaluations.createdAt, updatedAt: evaluations.updatedAt })
        .from(evaluations).leftJoin(profiles, eq(profiles.id, evaluations.evaluatorId))
        .where(and(eq(evaluations.interviewId, iv.id), eq(evaluations.accountId, ctx.accountId)));
      // row security already hides colleagues' evaluations until you have submitted yours
      const scoresOf = await withScores(tx, ctx.accountId, all);
      return { submitted: all.some((e) => e.evaluatorId === ctx.userId), items: all.map((e) => ({ ...e, scores: scoresOf(e) })) };
    });
    if (!out) return notFound(res);
    res.json(out);
  }));

  r.get("/:id/evaluation", h(async (req, res) => {
    const id = uuidSchema.safeParse(req.params.id);
    if (!id.success) return notFound(res);
    const ctx = ctxOf(req);
    const out = await withTenant(ctx, async (tx) => {
      const [ev] = await tx.select().from(evaluations).where(and(eq(evaluations.interviewId, id.data), eq(evaluations.accountId, ctx.accountId), eq(evaluations.evaluatorId, ctx.userId)));
      if (!ev) return null;
      return { ...ev, scores: (await withScores(tx, ctx.accountId, [ev]))(ev) };
    });
    if (!out) return notFound(res);
    res.json(out);
  }));

  return r;
}
