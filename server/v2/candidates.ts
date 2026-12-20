import { Router, type RequestHandler } from "express";
import multer from "multer";
import { randomBytes, randomUUID } from "node:crypto";
import { and, count, desc, eq, ilike, inArray, notInArray, or, sql } from "drizzle-orm";
import { candidateAssessments, candidates, jobs } from "../../shared/app-schema";
import { CANDIDATE_STATUSES, REVIEW_STATUSES } from "../../shared/app-constants";
import { withTenant, type Tx } from "../tenant/tenant";
import { requireRole } from "../auth2/authenticate";
import { rankOf } from "../auth2/types";
import { validateFile } from "../security/file-upload";
import { audit, badRequest, ctxOf, h, notFound, uuidSchema } from "./http";
import { assessmentSchema, createCandidateSchema, updateCandidateSchema } from "./schemas";
import type { ResumeStore } from "./resume-store";
import { z } from "zod";

/** Thrown inside the invite transaction to roll everything back (stage, booking code, queued email). */
class InviteRefused extends Error { constructor(readonly reason: string) { super(reason); } }
const INVITE_REFUSED: Record<string, string> = {
  no_booking_link: "Nothing was changed: you have no connected calendar to book into. Connect Google Calendar or Calendly in Integrations, then invite again.",
  gmail_not_connected: "Nothing was changed: your Gmail is not connected, so the invitation could not be emailed. Connect Gmail, or invite without sending an email.",
  sender_not_allowed: "Nothing was changed: your Gmail account is not allowed to send for this workspace. Reconnect Gmail, or invite without sending an email.",
};

export interface CandidatesDeps { authenticate: RequestHandler; requireTenant: RequestHandler; resumeStore: Pick<ResumeStore, "put" | "signedUrl" | "remove">; appUrl: string }

const CAN_EDIT = requireRole(5);    // admin..projectManager
const CAN_DECIDE = requireRole(4);  // reject / talent pool / assessment scores: director and above (also enforced by the database)
const SIGNED_URL_SECONDS = 60;

/** What each caller may see of a candidate row: internals never leave the server; sensitive extras are for director and above. */
function shape(c: Record<string, any>, rank: number) {
  const { resumePath, ghlContactId, deletedAt, ...rest } = c;
  if (rank > 4) { delete rest.expectedSalary; delete rest.retentionUntil; delete rest.anonymizedAt; delete rest.consentGivenAt; delete rest.consentVersion; }
  return { ...rest, hasResumeFile: !!resumePath };
}

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024, files: 1, fields: 0 } });

// everything except the large parsed-résumé blob and the raw answers (those are on the detail view)
const listColumns = {
  id: candidates.id, jobId: candidates.jobId, name: candidates.name, email: candidates.email, phone: candidates.phone, location: candidates.location,
  source: candidates.source, status: candidates.status, finalDecision: candidates.finalDecision, skills: candidates.skills,
  experienceYears: candidates.experienceYears, matchScore: candidates.matchScore, lastInterviewAt: candidates.lastInterviewAt,
  hasResume: sql<boolean>`(${candidates.resumePath} is not null or ${candidates.resumeLink} is not null)`,
  createdAt: candidates.createdAt, updatedAt: candidates.updatedAt,
  jobTitle: jobs.title,
};

/** Queue an email from the signed-in person's Gmail. Returns "queued" or why not. Runs in the caller's transaction. */
export async function queueEmail(tx: Tx, template: string, candidateId: string, vars: Record<string, string>): Promise<string> {
  return ((await tx.execute(sql`select app.enqueue_email(${template}::text, ${candidateId}::uuid, ${JSON.stringify(vars)}::jsonb) as s`)).rows[0] as { s: string }).s;
}

export function createCandidatesRouter(d: CandidatesDeps) {
  const r = Router();
  r.use(d.authenticate, d.requireTenant);

  const one = async (tx: Tx, id: string, accountId: string) =>
    (await tx.select().from(candidates).where(and(eq(candidates.id, id), eq(candidates.accountId, accountId))))[0];

  r.get("/", h(async (req, res) => {
    const q = z.object({
      jobId: z.string().uuid().optional(), status: z.enum(CANDIDATE_STATUSES).optional(), stage: z.enum(["screening", "review"]).optional(), q: z.string().trim().max(100).optional(),
      limit: z.coerce.number().int().min(1).max(200).default(100), offset: z.coerce.number().int().min(0).max(10_000).default(0),
    }).safeParse(req.query);
    if (!q.success) return badRequest(res, q.error);
    const ctx = ctxOf(req);
    const term = q.data.q ? `%${q.data.q.replace(/[\\%_]/g, "\\$&")}%` : undefined;
    const where = and(eq(candidates.accountId, ctx.accountId),
      q.data.jobId ? eq(candidates.jobId, q.data.jobId) : undefined, q.data.status ? eq(candidates.status, q.data.status) : undefined,
      q.data.stage === "review" ? inArray(candidates.status, [...REVIEW_STATUSES]) : q.data.stage === "screening" ? notInArray(candidates.status, [...REVIEW_STATUSES]) : undefined,
      term ? or(ilike(candidates.name, term), sql`${candidates.email}::text ilike ${term}`) : undefined);
    const out = await withTenant(ctx, async (tx) => ({
      items: await tx.select(listColumns).from(candidates).leftJoin(jobs, and(eq(jobs.id, candidates.jobId), eq(jobs.accountId, candidates.accountId))).where(where).orderBy(desc(candidates.createdAt)).limit(q.data.limit).offset(q.data.offset),
      total: (await tx.select({ n: count() }).from(candidates).where(where))[0].n,
    }));
    res.json(out);
  }));

  r.post("/", CAN_EDIT, h(async (req, res) => {
    const body = createCandidateSchema.safeParse(req.body);
    if (!body.success) return badRequest(res, body.error);
    const ctx = ctxOf(req);
    // salary is director-and-above information: lower roles can neither read nor write it
    if (body.data.expectedSalary != null && rankOf(req.tenant!.role) > 4) return res.status(403).json({ message: "Only directors and above can record expected salary" });
    const { status, ...v } = body.data;
    const row = await withTenant(ctx, async (tx) => {
      const [c] = await tx.insert(candidates).values({
        accountId: ctx.accountId, name: v.name, email: v.email, jobId: v.jobId ?? null, phone: v.phone ?? null, location: v.location ?? null,
        resumeLink: v.resumeLink ?? null, source: v.source ?? "manual", skills: v.skills ?? [], experienceYears: v.experienceYears ?? null,
        expectedSalary: v.expectedSalary ?? null, notes: v.notes ?? null,
        ...(status && !["rejected", "talent_pool", "offer_sent", "offer_accepted"].includes(status) ? { status } : {}),
      }).returning();
      await audit(tx, "candidate.create", "candidate", c.id, { source: c.source });
      return c;
    });
    res.status(201).json(shape(row, rankOf(req.tenant!.role)));
  }));

  r.get("/:id", h(async (req, res) => {
    const id = uuidSchema.safeParse(req.params.id);
    if (!id.success) return notFound(res);
    const ctx = ctxOf(req);
    const out = await withTenant(ctx, async (tx) => {
      const c = await one(tx, id.data, ctx.accountId);
      if (!c) return null;
      const [job] = c.jobId ? await tx.select({ id: jobs.id, title: jobs.title, jobNumber: jobs.jobNumber, status: jobs.status }).from(jobs).where(and(eq(jobs.id, c.jobId), eq(jobs.accountId, ctx.accountId))) : [];
      const [assessment] = await tx.select().from(candidateAssessments).where(and(eq(candidateAssessments.candidateId, c.id), eq(candidateAssessments.accountId, ctx.accountId)));
      return { ...shape(c, rankOf(req.tenant!.role)), job: job ?? null, assessment: assessment ?? null }; // the storage key stays on the server: use GET /:id/resume
    });
    if (!out) return notFound(res);
    res.json(out);
  }));

  r.patch("/:id", CAN_EDIT, h(async (req, res) => {
    const id = uuidSchema.safeParse(req.params.id);
    const body = updateCandidateSchema.safeParse(req.body);
    if (!id.success) return notFound(res);
    if (!body.success) return badRequest(res, body.error);
    if (!Object.keys(body.data).length) return res.status(400).json({ message: "Nothing to update" });
    const ctx = ctxOf(req);
    if (body.data.expectedSalary != null && rankOf(req.tenant!.role) > 4) return res.status(403).json({ message: "Only directors and above can record expected salary" });
    // The stage box on the edit form only moves a candidate between the early stages. Decisions have their own actions,
    // and "completed" interview stages are set by the interview itself or by someone who can decide (director and above).
    const nextStatus = body.data.status;
    if (nextStatus) {
      if (["rejected", "talent_pool", "offer_sent", "offer_accepted"].includes(nextStatus)) return res.status(400).json({ message: "Use the reject, talent pool or offer actions to make that decision" });
      if (rankOf(req.tenant!.role) > 4 && nextStatus.endsWith("_completed") && nextStatus !== "assessment_completed") return res.status(403).json({ message: "Only directors and above can mark an interview stage as completed" });
    }
    const c = await withTenant(ctx, async (tx) => {
      const [row] = await tx.update(candidates).set(body.data).where(and(eq(candidates.id, id.data), eq(candidates.accountId, ctx.accountId))).returning();
      if (row) await audit(tx, "candidate.update", "candidate", row.id, { fields: Object.keys(body.data) });
      return row;
    });
    if (!c) return notFound(res);
    res.json(shape(c, rankOf(req.tenant!.role)));
  }));

  // ---- decisions (the database stamps who/when and refuses anyone below director) -------------------
  const decide = (decision: "rejected" | "talent_pool" | "pending", action: string) => h(async (req, res) => {
    const id = uuidSchema.safeParse(req.params.id);
    const body = z.object({ sendEmail: z.boolean().default(true) }).strict().safeParse(req.body ?? {});
    if (!id.success) return notFound(res);
    if (!body.success) return badRequest(res, body.error);
    const ctx = ctxOf(req);
    const out = await withTenant(ctx, async (tx) => {
      const cur = await one(tx, id.data, ctx.accountId);
      if (!cur) return { kind: "missing" as const };
      const inOffer = cur.finalDecision === "offer" || cur.status === "offer_sent" || cur.status === "offer_accepted";
      // an offer in progress or accepted is not undone from here; reopen only applies to rejected / talent-pool candidates
      if (inOffer || (decision === "pending" && cur.finalDecision === "pending")) return { kind: "conflict" as const };
      const set = decision === "pending" ? { finalDecision: "pending", status: "application_submitted" } : { finalDecision: decision, status: decision };
      const [row] = await tx.update(candidates).set(set).where(and(eq(candidates.id, id.data), eq(candidates.accountId, ctx.accountId), eq(candidates.finalDecision, cur.finalDecision), eq(candidates.status, cur.status))).returning();
      if (!row) return { kind: "conflict" as const }; // changed by someone else in the meantime
      await audit(tx, action, "candidate", row.id, { fromStatus: cur.status, fromDecision: cur.finalDecision });
      // the email is queued in the same transaction as the decision: both happen or neither does
      const emailStatus = decision === "pending" ? "not_requested" : body.data.sendEmail ? await queueEmail(tx, decision === "rejected" ? "rejection" : "talent_pool", row.id, {}) : "not_requested";
      return { kind: "ok" as const, row, emailStatus };
    });
    if (out.kind === "missing") return notFound(res);
    if (out.kind === "conflict") return res.status(409).json({ message: "This candidate's state does not allow that action" });
    res.json({ ...shape(out.row, rankOf(req.tenant!.role)), emailStatus: out.emailStatus });
  });
  // Moves the candidate to "interview invitation sent" (first round) and emails the invitation with a personal, one-time booking link.
  r.post("/:id/invite-to-interview", CAN_EDIT, h(async (req, res) => {
    const id = uuidSchema.safeParse(req.params.id);
    const body = z.object({ sendEmail: z.boolean().default(true) }).strict().safeParse(req.body ?? {});
    if (!id.success) return notFound(res);
    if (!body.success) return badRequest(res, body.error);
    const ctx = ctxOf(req);
    const cid = id.data, wantEmail = body.data.sendEmail;
    let out: Awaited<ReturnType<typeof runInvite>>;
    try { out = await runInvite(); } catch (e) {
      if (e instanceof InviteRefused) return res.status(409).json({ message: INVITE_REFUSED[e.reason] ?? "The invitation could not be sent, so nothing was changed.", emailStatus: e.reason });
      throw e;
    }
    function runInvite() { return withTenant(ctx, async (tx) => {
      const cur = await one(tx, cid, ctx.accountId);
      if (!cur) return { kind: "missing" as const };
      // only early candidates are invited (this must not pull someone back from a later round)
      if (!["application_submitted", "assessment_sent", "assessment_completed", "interview_1_sent"].includes(cur.status)) return { kind: "conflict" as const };
      const [row] = await tx.update(candidates).set({ status: "interview_1_sent" }).where(and(eq(candidates.id, cid), eq(candidates.accountId, ctx.accountId))).returning();
      await audit(tx, "candidate.invite_to_interview", "candidate", cid, {});
      let emailStatus = "not_requested", bookingLink: string | undefined;
      {
        // the link uses the inviter's own booking page; without one the candidate is not emailed (nothing would let them book)
        const mine = (await tx.execute(sql`select id, booking_slug from app.integrations where account_id = ${ctx.accountId}::uuid and user_id = ${ctx.userId}::uuid
            and provider in ('google-calendar', 'calendly') and status = 'connected' and is_enabled order by (provider = 'google-calendar') desc limit 1`)).rows[0] as { id: string; booking_slug: string | null } | undefined;
        // an invitation nobody can act on must not move the candidate: no booking page means nothing is changed
        if (!mine) throw new InviteRefused("no_booking_link");
        {
          const slug = mine.booking_slug ?? ((await tx.execute(sql`select app.rotate_booking_slug(${mine.id}::uuid) as s`)).rows[0] as { s: string }).s;
          const code = randomBytes(24).toString("hex");
          await tx.execute(sql`select app.set_booking_code(${cid}::uuid, ${code}::text, 14::int)`);
          bookingLink = `${d.appUrl.replace(/\/+$/, "")}/book/${slug}#code=${code}`; // after #, so the code is never sent to a server or written to its logs
          emailStatus = wantEmail ? await queueEmail(tx, "interview_invitation", cid, { bookingLink }) : "not_requested";
          // the email was asked for but could not be queued: undo the stage change and the new booking code (all or nothing)
          if (wantEmail && emailStatus !== "queued") throw new InviteRefused(emailStatus);
        }
      }
      return { kind: "ok" as const, row, emailStatus, bookingLink };
    }); }
    if (out.kind === "missing") return notFound(res);
    if (out.kind === "conflict") return res.status(409).json({ message: "This candidate's stage does not allow an interview invitation" });
    // the personal link is shown to the staff member too (like the offer link), so they can pass it on if email is not set up
    res.setHeader("Cache-Control", "no-store");
    res.json({ ...shape(out.row, rankOf(req.tenant!.role)), emailStatus: out.emailStatus, bookingLink: out.bookingLink });
  }));

  // What was queued, sent or given up for this candidate. Read from the outbox (directors and above see every email; a project manager sees the ones they queued themselves);
  // "sent" means Gmail accepted it. Whether it reaches the inbox is outside our knowledge.
  r.get("/:id/emails", CAN_EDIT, h(async (req, res) => {
    const id = uuidSchema.safeParse(req.params.id);
    if (!id.success) return notFound(res);
    const cid = id.data;
    const ctx = ctxOf(req);
    const rows = await withTenant(ctx, async (tx) => {
      if (!(await one(tx, cid, ctx.accountId))) return null;
      return (await tx.execute(sql`select id::text, payload->>'template' as template, status, last_error, created_at from app.outbox
        where account_id = ${ctx.accountId}::uuid and type = 'email' and payload->>'candidateId' = ${cid}::text order by id desc limit 30`)).rows as unknown as { id: string; template: string; status: string; last_error: string | null; created_at: string | Date }[];
    });
    if (!rows) return notFound(res);
    const NOTE: Record<string, string> = { "candidate moved on": "The candidate's stage changed before it was sent.", "link was replaced": "A newer invitation replaced this one.", "interview is no longer scheduled": "The interview was cancelled or moved before it was sent.", "candidate is gone": "The candidate was removed.", "a newer confirmation replaced this one": "A newer confirmation with the updated time replaced this one." };
    res.setHeader("Cache-Control", "no-store");
    res.json(rows.map((o) => ({
      id: o.id, template: o.template, createdAt: o.created_at,
      status: o.status === "processed" ? (o.last_error ? "not_sent" : "sent") : o.status === "pending" || o.status === "processing" ? "waiting" : "failed",
      note: o.status === "processed" && o.last_error ? (NOTE[o.last_error] ?? "It was skipped.") : null,
    })));
  }));

  r.post("/:id/reject", CAN_DECIDE, decide("rejected", "candidate.reject"));
  r.post("/:id/talent-pool", CAN_DECIDE, decide("talent_pool", "candidate.talent_pool"));
  r.post("/:id/reopen", CAN_DECIDE, decide("pending", "candidate.reopen"));

  r.delete("/:id", CAN_DECIDE, h(async (req, res) => {
    const id = uuidSchema.safeParse(req.params.id);
    if (!id.success) return notFound(res);
    const ctx = ctxOf(req);
    const found = await withTenant(ctx, async (tx) => {
      if (!(await one(tx, id.data, ctx.accountId))) return false;
      await tx.execute(sql`select app.soft_delete('candidates'::text, ${id.data}::uuid)`);
      return true;
    });
    if (!found) return notFound(res);
    res.status(204).end();
  }));

  // ---- erase: a candidate asked for their data to be deleted (admin, CEO, COO). Cannot be undone. ----
  // The database function checks the role again, clears the personal details and writes the audit entry; the résumé file is removed here.
  r.post("/:id/erase", requireRole(3), h(async (req, res) => {
    const id = uuidSchema.safeParse(req.params.id);
    const body = z.object({ confirm: z.literal(true) }).strict().safeParse(req.body);
    if (!id.success) return notFound(res);
    if (!body.success) return res.status(400).json({ message: "Please confirm that you want to erase this person" });
    const ctx = ctxOf(req);
    const resumePath = await withTenant(ctx, async (tx) => {
      const [row] = await tx.select({ resumePath: candidates.resumePath, anonymizedAt: candidates.anonymizedAt }).from(candidates).where(and(eq(candidates.id, id.data), eq(candidates.accountId, ctx.accountId)));
      if (!row) return undefined;
      if (row.anonymizedAt) return null; // already erased: nothing more to do
      await tx.execute(sql`select app.erase_candidate(${id.data}::uuid)`);
      return row.resumePath ?? null;
    });
    if (resumePath === undefined) return notFound(res);
    if (resumePath && resumePath.startsWith(`${ctx.accountId}/`)) await d.resumeStore.remove(resumePath).catch(() => {}); // best effort; the cleanup job catches leftovers
    res.setHeader("Cache-Control", "no-store");
    res.json({ erased: true });
  }));

  // ---- résumé: recruiter upload and short-lived download link ---------------------------------------
  r.post("/:id/resume", CAN_EDIT, upload.single("resume"), h(async (req, res) => {
    const id = uuidSchema.safeParse(req.params.id);
    if (!id.success) return notFound(res);
    const ctx = ctxOf(req);
    if (!req.file) return res.status(400).json({ message: "No file provided" });
    const v = await validateFile(req.file, req);
    if (!v.valid) return res.status(400).json({ message: v.error ?? "File validation failed" });
    const existing = await withTenant(ctx, (tx) => one(tx, id.data, ctx.accountId));
    if (!existing) return notFound(res);
    const path = `${ctx.accountId}/${randomUUID()}.pdf`;
    await d.resumeStore.put(path, req.file.buffer);
    const old = existing.resumePath;
    try {
      await withTenant(ctx, async (tx) => {
        await tx.update(candidates).set({ resumePath: path }).where(and(eq(candidates.id, id.data), eq(candidates.accountId, ctx.accountId)));
        await audit(tx, "candidate.resume_upload", "candidate", id.data, {});
      });
    } catch (e) {
      await d.resumeStore.remove(path).catch(() => {}); // do not leave an unreferenced file behind
      throw e;
    }
    if (old && old.startsWith(`${ctx.accountId}/`)) await d.resumeStore.remove(old).catch(() => {}); // best effort; the cleanup job catches leftovers
    res.status(201).json({ hasResumeFile: true });
  }));

  r.get("/:id/resume", h(async (req, res) => {
    const id = uuidSchema.safeParse(req.params.id);
    if (!id.success) return notFound(res);
    const ctx = ctxOf(req);
    const c = await withTenant(ctx, (tx) => one(tx, id.data, ctx.accountId));
    if (!c?.resumePath || !c.resumePath.startsWith(`${ctx.accountId}/`)) return notFound(res);
    const url = await d.resumeStore.signedUrl(c.resumePath, SIGNED_URL_SECONDS);
    if (!url) return res.status(503).json({ message: "Résumé is temporarily unavailable" });
    await withTenant(ctx, (tx) => audit(tx, "candidate.resume_view", "candidate", c.id, {})); // logged only when a link was really issued
    res.setHeader("Cache-Control", "no-store");
    res.json({ url, expiresInSeconds: SIGNED_URL_SECONDS });
  }));

  // ---- assessment (HiPeople score for this candidate) -----------------------------------------------
  r.get("/:id/assessment", h(async (req, res) => {
    const id = uuidSchema.safeParse(req.params.id);
    if (!id.success) return notFound(res);
    const ctx = ctxOf(req);
    const [a] = await withTenant(ctx, (tx) => tx.select().from(candidateAssessments).where(and(eq(candidateAssessments.candidateId, id.data), eq(candidateAssessments.accountId, ctx.accountId))));
    if (!a) return notFound(res);
    res.json(a);
  }));

  r.put("/:id/assessment", CAN_DECIDE, h(async (req, res) => {
    const id = uuidSchema.safeParse(req.params.id);
    const body = assessmentSchema.safeParse(req.body);
    if (!id.success) return notFound(res);
    if (!body.success) return badRequest(res, body.error);
    const ctx = ctxOf(req);
    const a = await withTenant(ctx, async (tx) => {
      if (!(await one(tx, id.data, ctx.accountId))) return null;
      const v = { score: body.data.score?.toString() ?? null, percentile: body.data.percentile?.toString() ?? null, link: body.data.link ?? null, ...(body.data.completedAt !== undefined ? { completedAt: body.data.completedAt } : {}) }; // an omitted date keeps the stored one
      const [row] = await tx.insert(candidateAssessments).values({ accountId: ctx.accountId, candidateId: id.data, provider: "hipeople", ...v })
        .onConflictDoUpdate({ target: [candidateAssessments.candidateId, candidateAssessments.provider], set: v }).returning();
      await audit(tx, "candidate.assessment", "candidate", id.data, {});
      return row;
    });
    if (!a) return notFound(res);
    res.json(a);
  }));

  return r;
}
