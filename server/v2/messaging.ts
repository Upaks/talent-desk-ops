import { Router, type RequestHandler } from "express";
import { sql } from "drizzle-orm";
import { z } from "zod";
import { withTenant } from "../tenant/tenant";
import { requireRole } from "../auth2/authenticate";
import { audit, badRequest, ctxOf, h, notFound, uuidSchema } from "./http";
import { DEFAULT_TEMPLATES, TEMPLATE_KEYS, TEMPLATE_VARS, renderTemplate, type TemplateKey } from "../email/templates";
import { candidateHtml } from "../email/candidate";

export interface MessagingDeps { authenticate: RequestHandler; requireTenant: RequestHandler }

const keySchema = z.enum(TEMPLATE_KEYS);
const templateSchema = z.object({
  subject: z.string().trim().min(1).max(300).refine((s) => !/[\r\n]/.test(s), "No line breaks in the subject"),
  body: z.string().trim().min(1).max(20_000),
}).strict();
const signOffSchema = z.object({
  name: z.string().trim().max(80).regex(/^[^\u0000-\u001f\u007f<>"\\\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]*$/, "No line breaks or the characters < > \" \\").nullish().transform((v) => (v ? v : null)),
}).strict();
const previewSchema = z.object({
  key: keySchema,
  subject: z.string().max(300),
  body: z.string().max(20_000),
  senderName: z.string().max(80).optional(),
}).strict();
const wordsIn = (s: string) => Array.from(s.matchAll(/\{\{\s*([A-Za-z]+)\s*\}\}/g), (m) => m[1]);

/** Workspace wording of the emails. Reading and editing: admin, ceo, coo (also enforced by the database). */
export function createEmailTemplatesRouter(d: MessagingDeps) {
  const r = Router();
  r.use(d.authenticate, d.requireTenant, requireRole(3));

  r.get("/", h(async (req, res) => {
    const ctx = ctxOf(req);
    const { rows, acct } = await withTenant(ctx, async (tx) => ({
      rows: (await tx.execute(sql`select key, subject, body from app.email_templates where account_id = ${ctx.accountId}::uuid`)).rows as { key: string; subject: string; body: string }[],
      acct: (await tx.execute(sql`select name, email_sign_off from app.accounts where id = ${ctx.accountId}::uuid`)).rows[0] as { name: string; email_sign_off: string | null } | undefined,
    }));
    const mine = new Map(rows.map((x) => [x.key, x]));
    res.json({ variables: TEMPLATE_VARS, companyName: acct?.name ?? "", signOff: acct?.email_sign_off ?? null, items: TEMPLATE_KEYS.map((k) => ({ key: k, ...(mine.get(k) ?? DEFAULT_TEMPLATES[k]), isCustom: mine.has(k) })) });
  }));

  // What the candidate will actually see: the real layout, filled with sample details. Nothing is sent or saved.
  // The same code that builds real emails builds this, so the preview cannot drift from what goes out.
  r.post("/preview", h(async (req, res) => {
    const body = previewSchema.safeParse(req.body);
    if (!body.success) return badRequest(res, body.error);
    const ctx = ctxOf(req);
    const info = await withTenant(ctx, async (tx) => ({
      company: ((await tx.execute(sql`select name from app.accounts where id = ${ctx.accountId}::uuid`)).rows[0] as { name: string } | undefined)?.name ?? "",
      person: ((await tx.execute(sql`select full_name from app.profiles where id = ${ctx.userId}::uuid`)).rows[0] as { full_name: string | null } | undefined)?.full_name ?? "",
    }));
    const clean = (s: string) => s.replace(/[\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 80);
    const links = { bookingLink: "https://example.com/book/your-personal-link", offerUrl: "https://example.com/offer/your-personal-link", meetingLink: "https://example.com/meet/your-interview" };
    const company = clean(info.company) || "Your company";
    const sender = clean(body.data.senderName ?? "") || clean(info.person) || "The person sending it";
    const vars = { candidateName: "Sam Rivera", jobTitle: "Senior Product Designer", companyName: company, senderName: sender, interviewTime: "Tuesday 14 January, 10:30 (GMT)", bookingLink: links.bookingLink, offerUrl: links.offerUrl };
    const t = renderTemplate({ subject: body.data.subject, body: body.data.body }, vars);
    if (body.data.key === "interview_confirmation" && !t.text.includes(links.meetingLink)) t.text = (t.text.replace(/\s+$/, "") + `\n\nJoin the interview here:\n${links.meetingLink}`).slice(0, 20_000); // as real emails do
    res.setHeader("Cache-Control", "no-store");
    // the preview copy is locked down: it may not load anything or run anything, and its links do nothing when clicked
    const html = candidateHtml({ subject: t.subject, text: t.text, companyName: company, senderName: sender, links })
      .replace("<head>", `<head>\n<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">\n<style>a{pointer-events:none;cursor:default}</style>`);
    res.json({ subject: t.subject, html });
  }));

  // Who the emails are signed by. Empty = the person who sends each email (the standard).
  r.put("/sign-off", h(async (req, res) => {
    const body = signOffSchema.safeParse(req.body);
    if (!body.success) return badRequest(res, body.error);
    const ctx = ctxOf(req);
    await withTenant(ctx, (tx) => tx.execute(sql`select app.set_email_sign_off(${body.data.name}::text)`)); // the function checks the role and writes the audit entry
    res.json({ signOff: body.data.name });
  }));

  r.put("/:key", h(async (req, res) => {
    const key = keySchema.safeParse(req.params.key);
    const body = templateSchema.safeParse(req.body);
    if (!key.success) return notFound(res);
    if (!body.success) return badRequest(res, body.error);
    const unknown = [...wordsIn(body.data.subject), ...wordsIn(body.data.body)].filter((w) => !(TEMPLATE_VARS as readonly string[]).includes(w));
    if (unknown.length) return res.status(400).json({ message: `Unknown placeholder: ${unknown[0]}`, allowed: TEMPLATE_VARS });
    // an invitation without its link, or an offer without its link, would be useless to the candidate
    if (key.data === "interview_invitation" && !wordsIn(body.data.body).includes("bookingLink")) return res.status(400).json({ message: "The invitation must include {{bookingLink}}" });
    if (key.data === "offer" && !wordsIn(body.data.body).includes("offerUrl")) return res.status(400).json({ message: "The offer email must include {{offerUrl}}" });
    const ctx = ctxOf(req);
    await withTenant(ctx, async (tx) => {
      await tx.execute(sql`insert into app.email_templates (account_id, key, subject, body) values (${ctx.accountId}::uuid, ${key.data}::text, ${body.data.subject}::text, ${body.data.body}::text)
        on conflict (account_id, key) do update set subject = excluded.subject, body = excluded.body, updated_at = now()`);
      await audit(tx, "email_template.update", "email_template", ctx.accountId, { key: key.data });
    });
    res.json({ key: key.data, ...body.data, isCustom: true });
  }));

  r.delete("/:key", h(async (req, res) => {
    const key = keySchema.safeParse(req.params.key);
    if (!key.success) return notFound(res);
    const ctx = ctxOf(req);
    await withTenant(ctx, async (tx) => {
      await tx.execute(sql`delete from app.email_templates where account_id = ${ctx.accountId}::uuid and key = ${key.data}::text`);
      await audit(tx, "email_template.reset", "email_template", ctx.accountId, { key: key.data });
    });
    res.json({ key: key.data, ...DEFAULT_TEMPLATES[key.data as TemplateKey], isCustom: false });
  }));
  return r;
}

/** The bell: recent workspace notifications with a per-person read marker. */
export function createNotificationsRouter(d: MessagingDeps) {
  const r = Router();
  r.use(d.authenticate, d.requireTenant);
  r.use((_req, res, next) => { res.set("Cache-Control", "no-store"); next(); });

  r.get("/", h(async (req, res) => {
    const q = z.object({ limit: z.coerce.number().int().min(1).max(100).default(30), before: z.string().datetime().optional() }).safeParse(req.query);
    if (!q.success) return badRequest(res, q.error);
    const ctx = ctxOf(req);
    const out = await withTenant(ctx, async (tx) => {
      const items = (await tx.execute(sql`select n.id, n.type, n.title, n.message, n.link, n.metadata, n.created_at as "createdAt", (r.user_id is not null) as read
          from app.notifications n left join app.notification_reads r on r.notification_id = n.id and r.user_id = ${ctx.userId}::uuid and r.account_id = n.account_id
         where n.account_id = ${ctx.accountId}::uuid and (${q.data.before ?? null}::timestamptz is null or n.created_at < ${q.data.before ?? null}::timestamptz)
         order by n.created_at desc limit ${q.data.limit}`)).rows;
      const unread = ((await tx.execute(sql`select count(*)::int as n from app.notifications n where n.account_id = ${ctx.accountId}::uuid and not exists
          (select 1 from app.notification_reads r where r.notification_id = n.id and r.user_id = ${ctx.userId}::uuid)`)).rows[0] as { n: number }).n;
      return { items, unread };
    });
    res.json(out);
  }));

  r.post("/read-all", h(async (req, res) => {
    const ctx = ctxOf(req);
    await withTenant(ctx, (tx) => tx.execute(sql`insert into app.notification_reads (account_id, notification_id, user_id)
      select n.account_id, n.id, ${ctx.userId}::uuid from app.notifications n where n.account_id = ${ctx.accountId}::uuid
         and not exists (select 1 from app.notification_reads r where r.notification_id = n.id and r.user_id = ${ctx.userId}::uuid)
       order by n.created_at desc limit 5000 on conflict do nothing`));
    res.json({ ok: true });
  }));

  r.post("/:id/read", h(async (req, res) => {
    const id = uuidSchema.safeParse(req.params.id);
    if (!id.success) return notFound(res);
    const ctx = ctxOf(req);
    const ok = await withTenant(ctx, async (tx) => {
      const n = await tx.execute(sql`select id from app.notifications where id = ${id.data}::uuid and account_id = ${ctx.accountId}::uuid`);
      if (!n.rows.length) return false;
      await tx.execute(sql`insert into app.notification_reads (account_id, notification_id, user_id) values (${ctx.accountId}::uuid, ${id.data}::uuid, ${ctx.userId}::uuid) on conflict do nothing`);
      return true;
    });
    if (!ok) return notFound(res);
    res.json({ ok: true });
  }));
  return r;
}
