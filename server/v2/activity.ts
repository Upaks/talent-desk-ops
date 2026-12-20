import { Router, type RequestHandler } from "express";
import { sql } from "drizzle-orm";
import { z } from "zod";
import { withTenant } from "../tenant/tenant";
import { requireRole } from "../auth2/authenticate";
import { badRequest, ctxOf, h } from "./http";

export interface ActivityDeps { authenticate: RequestHandler; requireTenant: RequestHandler }

type Group = "people" | "hiring" | "emails" | "access" | "connections";
/** What each recorded action is called. Anything not listed is housekeeping and is never shown. `sys` = no person in front of the sentence. */
const ACTIONS: Record<string, { text: string; group: Group; sys?: true }> = {
  "candidate.create": { text: "added a candidate", group: "people" }, "candidate.update": { text: "edited a candidate", group: "people" },
  "candidate.reject": { text: "rejected a candidate", group: "people" }, "candidate.talent_pool": { text: "moved a candidate to the talent pool", group: "people" },
  "candidate.reopen": { text: "reopened a candidate", group: "people" }, "candidate.invite_to_interview": { text: "invited a candidate to book an interview", group: "people" },
  "candidate.assessment": { text: "recorded an assessment", group: "people" }, "candidate.resume_view": { text: "opened a candidate's resume", group: "people" },
  "candidate.resume_upload": { text: "uploaded a resume", group: "people" }, "candidate.workflow_status": { text: "A workflow moved a candidate", group: "people", sys: true },
  "comment.create": { text: "commented on a candidate", group: "people" },
  "interview.create": { text: "scheduled an interview", group: "hiring" }, "interview.update": { text: "changed an interview", group: "hiring" },
  "interview.complete": { text: "completed an interview", group: "hiring" }, "interview.cancel": { text: "cancelled an interview", group: "hiring" },
  "interview.self_booked": { text: "A candidate booked an interview", group: "hiring", sys: true }, "evaluation.submit": { text: "submitted an interview evaluation", group: "hiring" },
  "job.create": { text: "created a job", group: "hiring" }, "job.update": { text: "edited a job", group: "hiring" }, "job.publish": { text: "published a job", group: "hiring" }, "job.close": { text: "closed a job", group: "hiring" },
  "offer.create": { text: "prepared an offer", group: "hiring" }, "offer.update": { text: "edited an offer", group: "hiring" }, "offer.send": { text: "sent an offer", group: "hiring" },
  "offer.withdraw": { text: "withdrew an offer", group: "hiring" }, "offer.delete": { text: "deleted an offer", group: "hiring" },
  "offer.contract_upload": { text: "uploaded an offer contract", group: "hiring" }, "offer.contract_view": { text: "opened an offer contract", group: "hiring" },
  "workflow.create": { text: "created a workflow", group: "hiring" }, "workflow.update": { text: "edited a workflow", group: "hiring" }, "workflow.run": { text: "ran a workflow", group: "hiring" },
  "form_template.create": { text: "created a form", group: "hiring" }, "form_template.update": { text: "edited a form", group: "hiring" }, "form_template.duplicate": { text: "copied a form", group: "hiring" },
  "email_template.update": { text: "changed the wording of an email", group: "emails" }, "email_template.reset": { text: "put an email back to the standard wording", group: "emails" },
  "workspace.rename": { text: "renamed the workspace", group: "access" },
  "workspace.email_sign_off": { text: "changed who emails are signed by", group: "emails" },
  "invitation.create": { text: "invited a team member", group: "access" }, "invitation.email": { text: "re-sent a team invitation", group: "access" },
  "member.role_change": { text: "changed someone's role", group: "access" }, "member.status_change": { text: "changed someone's access", group: "access" },
  "profile.update": { text: "changed their name", group: "access" }, "auth.password_change": { text: "changed their password", group: "access" },
  "integration.create": { text: "connected an integration", group: "connections" }, "integration.update": { text: "changed an integration", group: "connections" },
  "integration.delete": { text: "removed an integration", group: "connections" }, "integration.google_connect": { text: "connected Google", group: "connections" },
  "integration.calendly_connect": { text: "connected Calendly", group: "connections" }, "integration.availability_update": { text: "changed their booking hours", group: "connections" },
  "integration.import": { text: "imported contacts", group: "connections" },
};
const KEYS = Object.keys(ACTIONS);
const GROUPS = ["all", "people", "hiring", "emails", "access", "connections"] as const;
const keysIn = (g: string) => (g === "all" ? KEYS : KEYS.filter((k) => ACTIONS[k].group === g));

/** The workspace's activity log, newest first. Admin, CEO and COO only (also enforced by the database). Plain sentences: no addresses, no raw details. */
export function createActivityRouter(d: ActivityDeps) {
  const r = Router();
  r.use(d.authenticate, d.requireTenant, requireRole(3));
  r.use((_req, res, next) => { res.set("Cache-Control", "no-store"); next(); });

  r.get("/", h(async (req, res) => {
    const q = z.object({
      group: z.enum(GROUPS).default("all"),
      limit: z.coerce.number().int().min(1).max(100).default(30),
      before: z.string().regex(/^\d{1,18}$/).optional(),
    }).safeParse(req.query);
    if (!q.success) return badRequest(res, q.error);
    const ctx = ctxOf(req);
    const rows = await withTenant(ctx, async (tx) => (await tx.execute(sql`
      select a.id::text as id, a.action, a.created_at as at, p.full_name as who, a.actor_id is null as "noActor"
        from app.audit_log a left join app.profiles p on p.id = a.actor_id
       where a.account_id = ${ctx.accountId}::uuid
         and a.action in (select jsonb_array_elements_text(${JSON.stringify(keysIn(q.data.group))}::jsonb))
         and (${q.data.before ?? null}::bigint is null or a.id < ${q.data.before ?? null}::bigint)
       order by a.id desc limit ${q.data.limit + 1}`)).rows as Array<{ id: string; action: string; at: string | Date; who: string | null; noActor: boolean }>);
    const page = rows.slice(0, q.data.limit);
    res.json({
      items: page.map((x) => {
        const a = ACTIONS[x.action];
        const text = a.sys ? a.text : `${x.who?.trim() || (x.noActor ? "A candidate or HireOS" : "Someone")} ${a.text}`;
        return { id: x.id, text, group: a.group, at: new Date(x.at).toISOString() };
      }),
      next: rows.length > q.data.limit ? page[page.length - 1].id : null,
    });
  }));
  return r;
}
