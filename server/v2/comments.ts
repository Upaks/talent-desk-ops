import { Router, type RequestHandler } from "express";
import { and, asc, eq, ilike, inArray } from "drizzle-orm";
import { z } from "zod";
import { candidates, commentMentions, comments, jobs, profiles, accountMembers } from "../../shared/app-schema";
import { withTenant } from "../tenant/tenant";
import { audit, badRequest, ctxOf, h, notFound, uuidSchema } from "./http";
import { createCommentSchema } from "./schemas";

export interface CommentsDeps { authenticate: RequestHandler; requireTenant: RequestHandler }

export function createCommentsRouter(d: CommentsDeps) {
  const r = Router();
  r.use(d.authenticate, d.requireTenant);

  r.get("/", h(async (req, res) => {
    const q = z.object({ candidateId: z.string().uuid().optional(), jobId: z.string().uuid().optional() })
      .refine((v) => (v.candidateId ? 1 : 0) + (v.jobId ? 1 : 0) === 1).safeParse(req.query);
    if (!q.success) return badRequest(res, q.error);
    const ctx = ctxOf(req);
    const rows = await withTenant(ctx, async (tx) => {
      // comments of a deleted candidate/job must not stay readable
      const visible = q.data.candidateId
        ? await tx.select({ id: candidates.id }).from(candidates).where(and(eq(candidates.id, q.data.candidateId), eq(candidates.accountId, ctx.accountId)))
        : await tx.select({ id: jobs.id }).from(jobs).where(and(eq(jobs.id, q.data.jobId!), eq(jobs.accountId, ctx.accountId)));
      if (!visible.length) return [];
      const list = await tx.select({ id: comments.id, authorId: comments.authorId, authorName: profiles.fullName, body: comments.body, createdAt: comments.createdAt, updatedAt: comments.updatedAt })
        .from(comments).leftJoin(profiles, eq(profiles.id, comments.authorId))
        .where(and(eq(comments.accountId, ctx.accountId), q.data.candidateId ? eq(comments.candidateId, q.data.candidateId) : eq(comments.jobId, q.data.jobId!)))
        .orderBy(asc(comments.createdAt)).limit(500);
      const ids = list.map((c) => c.id);
      const ments = ids.length ? await tx.select().from(commentMentions).where(and(eq(commentMentions.accountId, ctx.accountId), inArray(commentMentions.commentId, ids))) : [];
      return list.map((c) => ({ ...c, mentions: ments.filter((m) => m.commentId === c.id).map((m) => m.userId) }));
    });
    res.json(rows);
  }));

  r.post("/", h(async (req, res) => {
    const body = createCommentSchema.safeParse(req.body);
    if (!body.success) return badRequest(res, body.error);
    const ctx = ctxOf(req);
    const out = await withTenant(ctx, async (tx) => {
      // the target must exist in THIS workspace (foreign keys also guarantee it)
      const target = body.data.candidateId
        ? await tx.select({ id: candidates.id }).from(candidates).where(and(eq(candidates.id, body.data.candidateId), eq(candidates.accountId, ctx.accountId)))
        : await tx.select({ id: jobs.id }).from(jobs).where(and(eq(jobs.id, body.data.jobId!), eq(jobs.accountId, ctx.accountId)));
      if (!target.length) return null;
      const [c] = await tx.insert(comments).values({ accountId: ctx.accountId, authorId: ctx.userId, candidateId: body.data.candidateId ?? null, jobId: body.data.jobId ?? null, body: body.data.body }).returning();
      const mentions = Array.from(new Set(body.data.mentions)).filter((u) => u !== ctx.userId);
      if (mentions.length) {
        const ok = await tx.select({ id: accountMembers.userId }).from(accountMembers).where(and(eq(accountMembers.accountId, ctx.accountId), eq(accountMembers.status, "active"), inArray(accountMembers.userId, mentions)));
        if (ok.length !== mentions.length) throw Object.assign(new Error("bad mention"), { code: "23514" }); // unknown or inactive member -> 400
      }
      if (mentions.length) await tx.insert(commentMentions).values(mentions.map((userId) => ({ accountId: ctx.accountId, commentId: c.id, userId })));
      await audit(tx, "comment.create", "comment", c.id, { mentions: mentions.length });
      return { ...c, mentions };
    });
    if (!out) return notFound(res);
    res.status(201).json(out);
  }));

  r.patch("/:id", h(async (req, res) => {
    const id = uuidSchema.safeParse(req.params.id);
    const body = z.object({ body: z.string().trim().min(1).max(10000) }).strict().safeParse(req.body);
    if (!id.success) return notFound(res);
    if (!body.success) return badRequest(res, body.error);
    const ctx = ctxOf(req);
    const [c] = await withTenant(ctx, (tx) => tx.update(comments).set({ body: body.data.body }).where(and(eq(comments.id, id.data), eq(comments.accountId, ctx.accountId), eq(comments.authorId, ctx.userId))).returning());
    if (!c) return notFound(res); // not found, or not yours
    await withTenant(ctx, (tx) => audit(tx, "comment.update", "comment", c.id, {}));
    res.json(c);
  }));

  r.delete("/:id", h(async (req, res) => {
    const id = uuidSchema.safeParse(req.params.id);
    if (!id.success) return notFound(res);
    const ctx = ctxOf(req);
    const gone = await withTenant(ctx, async (tx) => {
      const rows = await tx.delete(comments).where(and(eq(comments.id, id.data), eq(comments.accountId, ctx.accountId))).returning({ id: comments.id }); // RLS: author or admin
      if (rows.length) await audit(tx, "comment.delete", "comment", id.data, {});
      return rows.length > 0;
    });
    if (!gone) return notFound(res);
    res.status(204).end();
  }));

  return r;
}

/** Workspace members for @mention autocomplete (active members only). */
export function createMembersRouter(d: CommentsDeps) {
  const r = Router();
  r.use(d.authenticate, d.requireTenant);
  r.get("/mentions", h(async (req, res) => {
    const q = z.object({ q: z.string().trim().max(100).optional() }).safeParse(req.query);
    if (!q.success) return badRequest(res, q.error);
    const ctx = ctxOf(req);
    const term = q.data.q ? `%${q.data.q.replace(/[\\%_]/g, "\\$&")}%` : undefined;
    const rows = await withTenant(ctx, (tx) => tx.select({ id: profiles.id, fullName: profiles.fullName })
      .from(accountMembers).innerJoin(profiles, eq(profiles.id, accountMembers.userId))
      .where(and(eq(accountMembers.accountId, ctx.accountId), eq(accountMembers.status, "active"),
        term ? ilike(profiles.fullName, term) : undefined)).orderBy(profiles.fullName).limit(20));
    res.json(rows);
  }));
  return r;
}
