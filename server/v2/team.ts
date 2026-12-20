import { Router, type RequestHandler } from "express";
import { createHash, randomBytes } from "node:crypto";
import { sql } from "drizzle-orm";
import { z } from "zod";
import { withTenant } from "../tenant/tenant";
import { requireRole } from "../auth2/authenticate";
import { audit, badRequest, ctxOf, h, notFound, uuidSchema } from "./http";
import { displayName } from "../security/names";

export interface TeamMailer { send(msg: { to: string; subject: string; text: string }): Promise<void> }
export interface TeamDeps { authenticate: RequestHandler; requireTenant: RequestHandler; rateLimit: RequestHandler; mailer: TeamMailer; appUrl: string }

const ROLES = ["admin", "ceo", "coo", "director", "projectManager", "hiringManager"] as const;
const INVITE_ROLES = ["ceo", "coo", "director", "projectManager", "hiringManager"] as const;
const ROLE_LABEL: Record<string, string> = { ceo: "CEO", coo: "COO", director: "Director", projectManager: "Project Manager", hiringManager: "Hiring Manager", admin: "Admin" };
/** Names go into emails sent under the HireOS name: one short line, no control characters. */
const plain = (s: string | null | undefined, fallback: string) => (s ?? "").replace(/[\u0000-\u001f\u007f\u2028\u2029]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 80) || fallback;
const emailSchema = z.string().trim().toLowerCase().email().max(320);

/** People in the workspace and invitations. The database decides who may do what (rank rules live in the SQL functions). */
export function createTeamRouter(d: TeamDeps) {
  const r = Router();
  r.use(d.authenticate, d.requireTenant);
  r.use((_req, res, next) => { res.set("Cache-Control", "no-store"); next(); });

  r.get("/members", h(async (req, res) => {
    const ctx = ctxOf(req);
    const rows = await withTenant(ctx, async (tx) => (await tx.execute(sql`
      select m.id::text as id, m.user_id::text as "userId", coalesce(p.full_name, p.email::text) as "fullName", p.email::text as email,
             m.role, m.status, m.joined_at as "joinedAt", (a.owner_id = m.user_id) as "isOwner", (m.user_id = ${ctx.userId}::uuid) as "isYou"
        from app.account_members m join app.profiles p on p.id = m.user_id join app.accounts a on a.id = m.account_id
       where m.account_id = ${ctx.accountId}::uuid order by m.joined_at, p.full_name limit 500`)).rows);
    res.json(rows);
  }));

  const patchSchema = z.object({ role: z.enum(ROLES).optional(), status: z.enum(["active", "suspended"]).optional() }).strict()
    .refine((b) => b.role !== undefined || b.status !== undefined, "Nothing to change");
  r.patch("/members/:id", d.rateLimit, h(async (req, res) => {
    const id = uuidSchema.safeParse(req.params.id), b = patchSchema.safeParse(req.body);
    if (!id.success) return notFound(res);
    if (!b.success) return badRequest(res, b.error);
    const ctx = ctxOf(req);
    await withTenant(ctx, async (tx) => {
      if (b.data.role) await tx.execute(sql`select app.change_member_role(${id.data}::uuid, ${b.data.role}::text)`);
      if (b.data.status) await tx.execute(sql`select app.set_member_status(${id.data}::uuid, ${b.data.status}::text)`);
    });
    res.json({ ok: true });
  }));

  r.delete("/members/:id", d.rateLimit, h(async (req, res) => {
    const id = uuidSchema.safeParse(req.params.id);
    if (!id.success) return notFound(res);
    await withTenant(ctxOf(req), (tx) => tx.execute(sql`select app.remove_member(${id.data}::uuid)`));
    res.status(204).end();
  }));

  r.post("/transfer-ownership", d.rateLimit, h(async (req, res) => {
    if (req.auth?.aal !== "aal2") return res.status(403).json({ message: "Confirm with your authenticator app first", code: "mfa_required" });
    const b = z.object({ memberId: uuidSchema }).strict().safeParse(req.body);
    if (!b.success) return badRequest(res, b.error);
    await withTenant(ctxOf(req), (tx) => tx.execute(sql`select app.transfer_ownership(${b.data.memberId}::uuid)`));
    res.json({ ok: true });
  }));

  // Rename the workspace (admin, CEO, COO). The function checks the role, the name and writes the audit entry.
  r.put("/workspace", d.rateLimit, requireRole(3), h(async (req, res) => {
    const b = z.object({ name: z.string().transform((s) => s.replace(/\s+/g, " ").trim()).pipe(z.string().min(1).max(100).regex(/^[^\u0000-\u001f\u007f<>\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]+$/, "Use letters, numbers and common punctuation")) }).strict().safeParse(req.body);
    if (!b.success) return badRequest(res, b.error);
    await withTenant(ctxOf(req), (tx) => tx.execute(sql`select app.rename_account(${b.data.name}::text)`));
    res.json({ name: b.data.name });
  }));

  r.patch("/me", d.rateLimit, h(async (req, res) => {
    const b = z.object({ fullName: displayName(200) }).strict().safeParse(req.body);
    if (!b.success) return badRequest(res, b.error);
    const ctx = ctxOf(req);
    await withTenant(ctx, async (tx) => { await tx.execute(sql`update app.profiles set full_name = ${b.data.fullName}::text where id = ${ctx.userId}::uuid`); await audit(tx, "profile.update", "profile", ctx.userId, {}); });
    res.json({ fullName: b.data.fullName });
  }));

  // ---- invitations (admin, CEO, COO) ----------------------------------------------------------------
  r.use("/invitations", requireRole(3));
  r.get("/invitations", h(async (req, res) => {
    const ctx = ctxOf(req);
    const rows = await withTenant(ctx, async (tx) => (await tx.execute(sql`
      select id::text as id, email::text as email, role, status, created_at as "createdAt", expires_at as "expiresAt"
        from app.invitations where account_id = ${ctx.accountId}::uuid and status = 'pending' and expires_at > now() order by created_at desc limit 200`)).rows);
    res.json(rows);
  }));

  /** Creates the invitation and emails the link. The link is NEVER returned to the inviter: whoever holds it can create the invited account. */
  async function issue(ctx: ReturnType<typeof ctxOf>, email: string, role: string, replaceId?: string): Promise<{ id: string; emailSent: boolean }> {
    const raw = randomBytes(24).toString("hex"), hash = createHash("sha256").update(raw).digest("hex");
    const out = await withTenant(ctx, async (tx) => {
      const exists = (await tx.execute(sql`select 1 from app.account_members m join app.profiles p on p.id = m.user_id where m.account_id = ${ctx.accountId}::uuid and p.email = ${email}::extensions.citext`)).rows.length > 0;
      if (exists) return "member" as const;
      // at most 3 invitations to one address per day (also stops resend from being used to spam someone)
      const recent = Number(((await tx.execute(sql`select count(*) as n from app.invitations where account_id = ${ctx.accountId}::uuid and email = ${email}::extensions.citext and created_at > now() - interval '24 hours'`)).rows[0] as { n: string }).n);
      if (recent >= 3) return "limit" as const;
      // resend: the old invitation is only cancelled if the new one is created (same transaction)
      if (replaceId) await tx.execute(sql`select app.cancel_invitation(${replaceId}::uuid)`);
      const id = ((await tx.execute(sql`select app.create_invitation(${email}::extensions.citext, ${role}::text, ${hash}::text) as id`)).rows[0] as { id: string }).id;
      const names = (await tx.execute(sql`select (select full_name from app.profiles where id = ${ctx.userId}::uuid) as who, (select name from app.accounts where id = ${ctx.accountId}::uuid) as company`)).rows[0] as { who: string | null; company: string };
      return { id, who: plain(names.who, "A colleague"), company: plain(names.company, "your company") };
    });
    if (out === "member") throw Object.assign(new Error("member"), { code: "already_member" });
    if (out === "limit") throw Object.assign(new Error("limit"), { code: "too_many" });
    let emailSent = true;
    try {
      await d.mailer.send({
        to: email, subject: `${out.who} invited you to join ${out.company} on HireOS`,
        text: `${out.who} invited you to join ${out.company} on HireOS as ${ROLE_LABEL[role] ?? role}.\n\nOpen this link to accept (it works once and expires in 7 days):\n\n${d.appUrl.replace(/\/+$/, "")}/invite/${raw}\n\nIf you were not expecting this, you can ignore this message.`,
      });
    } catch { emailSent = false; }
    await withTenant(ctx, (tx) => audit(tx, "invitation.email", "invitation", out.id, { sent: emailSent }));
    return { id: out.id, emailSent };
  }

  const inviteSchema = z.object({ email: emailSchema, role: z.enum(INVITE_ROLES) }).strict();
  r.post("/invitations", d.rateLimit, h(async (req, res) => {
    const b = inviteSchema.safeParse(req.body);
    if (!b.success) return badRequest(res, b.error);
    try { res.status(201).json({ ...(await issue(ctxOf(req), b.data.email, b.data.role)), email: b.data.email, role: b.data.role }); }
    catch (e) { const c = (e as { code?: string }).code; if (c === "already_member") return res.status(409).json({ message: "That person is already in this workspace" }); if (c === "too_many") return res.status(429).json({ message: "This address has had several invitations today. Try again tomorrow." }); throw e; }
  }));

  r.post("/invitations/:id/resend", d.rateLimit, h(async (req, res) => {
    const id = uuidSchema.safeParse(req.params.id);
    if (!id.success) return notFound(res);
    const ctx = ctxOf(req);
    const inv = await withTenant(ctx, async (tx) => (await tx.execute(sql`select email::text as email, role from app.invitations where id = ${id.data}::uuid and account_id = ${ctx.accountId}::uuid and status = 'pending'`)).rows[0] as { email: string; role: string } | undefined);
    if (!inv) return notFound(res);
    try { res.json({ ...(await issue(ctx, inv.email, inv.role, id.data)), email: inv.email, role: inv.role }); }
    catch (e) { const c = (e as { code?: string }).code; if (c === "already_member") return res.status(409).json({ message: "That person is already in this workspace" }); if (c === "too_many") return res.status(429).json({ message: "This address has had several invitations today. Try again tomorrow." }); throw e; }
  }));

  r.delete("/invitations/:id", d.rateLimit, h(async (req, res) => {
    const id = uuidSchema.safeParse(req.params.id);
    if (!id.success) return notFound(res);
    await withTenant(ctxOf(req), (tx) => tx.execute(sql`select app.cancel_invitation(${id.data}::uuid)`));
    res.status(204).end();
  }));
  return r;
}
