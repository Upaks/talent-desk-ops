import { Router, type RequestHandler } from "express";
import { sql } from "drizzle-orm";
import { z } from "zod";
import { withTenant } from "../tenant/tenant";
import { rankOf } from "../auth2/types";
import { requireRole } from "../auth2/authenticate";
import { badRequest, ctxOf, h } from "./http";

export interface AnalyticsDeps { authenticate: RequestHandler; requireTenant: RequestHandler }

/** Sentences for the activity feed. Anything not listed here is housekeeping and is not shown. */
const ACTIVITY: Record<string, string> = {
  "candidate.create": "added a candidate", "candidate.reject": "rejected a candidate", "candidate.talent_pool": "moved a candidate to the talent pool",
  "candidate.reopen": "reopened a candidate", "candidate.invite_to_interview": "invited a candidate to interview", "candidate.assessment": "recorded an assessment",
  "candidate.workflow_status": "A workflow moved a candidate", "comment.create": "commented on a candidate",
  "interview.create": "scheduled an interview", "interview.complete": "completed an interview", "interview.cancel": "cancelled an interview", "interview.self_booked": "A candidate booked an interview",
  "evaluation.submit": "submitted an interview evaluation", "job.create": "created a job", "job.publish": "published a job", "job.close": "closed a job",
  "offer.create": "prepared an offer", "offer.send": "sent an offer", "offer.withdraw": "withdrew an offer",
  "member.role_change": "changed someone's role", "member.status_change": "changed someone's access", "invitation.create": "invited a team member",
  "workflow.create": "created a workflow", "workflow.run": "ran a workflow", "integration.import": "imported contacts",
};
const SYSTEM_VOICE = new Set(["candidate.workflow_status", "interview.self_booked"]); // the action text is a full sentence with no person in front

const RANGE = z.enum(["7", "30", "90", "365", "all"]).default("30");

/** Dashboard and report numbers. Everything is counted by the database in a few grouped queries and only for the signed-in workspace. */
export function createAnalyticsRouter(d: AnalyticsDeps) {
  const r = Router();
  r.use(d.authenticate, d.requireTenant);
  r.use((_req, res, next) => { res.set("Cache-Control", "no-store"); next(); });

  r.get("/dashboard", h(async (req, res) => {
    const ctx = ctxOf(req), rank = rankOf(req.tenant!.role);
    const out = await withTenant(ctx, async (tx) => {
      const stats = (await tx.execute(sql`select
          (select count(*)::int from app.jobs where account_id = ${ctx.accountId}::uuid and deleted_at is null and status = 'active') as "activeJobs",
          (select count(*)::int from app.candidates where account_id = ${ctx.accountId}::uuid and deleted_at is null) as "totalCandidates",
          (select count(*)::int from app.candidates where account_id = ${ctx.accountId}::uuid and deleted_at is null and status in ('interview_1_scheduled', 'interview_2_scheduled')) as "scheduledInterviews",
          (select count(*)::int from app.candidates where account_id = ${ctx.accountId}::uuid and deleted_at is null and status = 'offer_sent') as "offersSent"`)).rows[0];
      let recentActivity: Array<{ id: string; text: string; at: string }>;
      if (rank <= 3) {
        const rows = (await tx.execute(sql`select a.id::text as id, a.action, p.full_name as who, a.created_at as at from app.audit_log a left join app.profiles p on p.id = a.actor_id
            where a.account_id = ${ctx.accountId}::uuid and a.action in (select jsonb_array_elements_text(${JSON.stringify(Object.keys(ACTIVITY))}::jsonb)) order by a.created_at desc limit 10`)).rows as Array<{ id: string; action: string; who: string | null; at: string | Date }>;
        recentActivity = rows.map((x) => ({ id: x.id, text: SYSTEM_VOICE.has(x.action) ? ACTIVITY[x.action] : `${x.who ?? "Someone"} ${ACTIVITY[x.action]}`, at: new Date(x.at).toISOString() }));
      } else {
        // the audit trail is for admin/ceo/coo; everyone else sees the workspace notifications
        const rows = (await tx.execute(sql`select id::text as id, title, created_at as at from app.notifications where account_id = ${ctx.accountId}::uuid order by created_at desc limit 10`)).rows as Array<{ id: string; title: string; at: string | Date }>;
        recentActivity = rows.map((x) => ({ id: x.id, text: x.title, at: new Date(x.at).toISOString() }));
      }
      return { stats, recentActivity };
    });
    res.json(out);
  }));

  // Where candidates are now. "Reached" counts people who are at that stage or beyond it, or who have the matching record
  // (an interview, an offer): rejected and talent-pool people are shown separately because the system does not keep every past stage.
  r.get("/funnel", h(async (req, res) => {
    const q = z.object({ dateRange: RANGE, jobId: z.string().uuid().optional() }).safeParse(req.query);
    if (!q.success) return badRequest(res, q.error);
    const ctx = ctxOf(req);
    const days = q.data.dateRange === "all" ? null : Number(q.data.dateRange);
    const offersVisible = rankOf(req.tenant!.role) <= 4; // offer records are director-and-above only; others are counted by stage alone
    const row = await withTenant(ctx, async (tx) => (await tx.execute(sql`
      with c as (
        select c.id, c.status,
               (exists (select 1 from app.interviews i where i.candidate_id = c.id and i.account_id = c.account_id and i.status <> 'cancelled') or
                exists (select 1 from app.candidate_assessments a where a.candidate_id = c.id and a.account_id = c.account_id and a.completed_at is not null)) as had_interview_or_assessment,
               exists (select 1 from app.interviews i where i.candidate_id = c.id and i.account_id = c.account_id and i.status <> 'cancelled') as had_interview,
               (${offersVisible}::boolean and exists (select 1 from app.offers o where o.candidate_id = c.id and o.account_id = c.account_id and o.sent_at is not null)) as had_offer,
               exists (select 1 from app.candidate_assessments a where a.candidate_id = c.id and a.account_id = c.account_id and a.completed_at is not null) as had_assessment
          from app.candidates c
         where c.account_id = ${ctx.accountId}::uuid and c.deleted_at is null
           and (${days}::int is null or c.created_at >= now() - make_interval(days => ${days}::int))
           and (${q.data.jobId ?? null}::uuid is null or c.job_id = ${q.data.jobId ?? null}::uuid))
      select count(*)::int as applications,
             count(*) filter (where status in ('assessment_completed', 'interview_1_sent', 'interview_1_scheduled', 'interview_1_completed', 'interview_2_scheduled', 'interview_2_completed', 'offer_sent', 'offer_accepted') or had_interview or had_offer or had_assessment)::int as assessments,
             count(*) filter (where had_interview or status in ('interview_1_sent', 'interview_1_scheduled', 'interview_1_completed', 'interview_2_scheduled', 'interview_2_completed', 'offer_sent', 'offer_accepted') or had_offer)::int as interviews,
             count(*) filter (where had_offer or status in ('offer_sent', 'offer_accepted'))::int as offers,
             count(*) filter (where status = 'offer_accepted')::int as hires,
             count(*) filter (where status = 'rejected')::int as rejected,
             count(*) filter (where status = 'talent_pool')::int as "talentPool"
        from c`)).rows[0] as Record<string, number>);
    const pct = (a: number, b: number) => (b ? Math.round((a / b) * 1000) / 10 : 0);
    res.json({ ...row, rates: { assessment: pct(row.assessments, row.applications), interview: pct(row.interviews, row.applications), offer: pct(row.offers, row.applications), hire: pct(row.hires, row.applications) }, dateRange: q.data.dateRange });
  }));

  r.get("/job-performance", h(async (req, res) => {
    const q = z.object({ dateRange: z.enum(["7", "30", "90", "365", "all"]).default("all") }).safeParse(req.query);
    if (!q.success) return badRequest(res, q.error);
    const ctx = ctxOf(req);
    const days = q.data.dateRange === "all" ? null : Number(q.data.dateRange);
    const offersVisible = rankOf(req.tenant!.role) <= 4;
    const rows = await withTenant(ctx, async (tx) => (await tx.execute(sql`
      with c as (
        select c.id, c.job_id, c.status,
               exists (select 1 from app.interviews i where i.candidate_id = c.id and i.account_id = c.account_id and i.status <> 'cancelled') as had_interview,
               (${offersVisible}::boolean and exists (select 1 from app.offers o where o.candidate_id = c.id and o.account_id = c.account_id and o.sent_at is not null)) as had_offer,
               exists (select 1 from app.candidate_assessments a where a.candidate_id = c.id and a.account_id = c.account_id and a.completed_at is not null) as had_assessment
          from app.candidates c where c.account_id = ${ctx.accountId}::uuid and c.deleted_at is null and c.job_id is not null and (${days}::int is null or c.created_at >= now() - make_interval(days => ${days}::int)))
      select j.id, j.title, j.status, j.department,
             count(c.id)::int as applications,
             count(c.id) filter (where c.status in ('assessment_completed', 'interview_1_sent', 'interview_1_scheduled', 'interview_1_completed', 'interview_2_scheduled', 'interview_2_completed', 'offer_sent', 'offer_accepted') or c.had_interview or c.had_offer or c.had_assessment)::int as assessments,
             count(c.id) filter (where c.had_interview or c.had_offer or c.status in ('interview_1_sent', 'interview_1_scheduled', 'interview_1_completed', 'interview_2_scheduled', 'interview_2_completed', 'offer_sent', 'offer_accepted'))::int as interviews,
             count(c.id) filter (where c.had_offer or c.status in ('offer_sent', 'offer_accepted'))::int as offers,
             count(c.id) filter (where c.status = 'offer_accepted')::int as hires,
             count(c.id) filter (where c.status = 'rejected')::int as rejected
        from app.jobs j left join c on c.job_id = j.id
       where j.account_id = ${ctx.accountId}::uuid and j.deleted_at is null
       group by j.id order by j.created_at desc limit 200`)).rows);
    res.json(rows);
  }));

  // Real hiring times: from the day the person applied to the day they accepted the offer.
  // Director and above only (offers are visible to them only), which is also why names can be shown.
  r.get("/time-to-hire", requireRole(4), h(async (req, res) => {
    const ctx = ctxOf(req);
    const out = await withTenant(ctx, async (tx) => {
      // one row per candidate (their latest accepted offer); the totals are computed over ALL hires, the list shows the newest 100
      const base = sql`select distinct on (c.id) c.id::text as id, c.name, c.job_id::text as "jobId", c.created_at as "appliedAt", o.responded_at as "hiredAt",
               greatest(0, round((extract(epoch from (o.responded_at - c.created_at)) / 86400)::numeric, 1))::float as days
          from app.offers o join app.candidates c on c.id = o.candidate_id and c.account_id = o.account_id and c.deleted_at is null
         where o.account_id = ${ctx.accountId}::uuid and o.status = 'accepted' and o.responded_at is not null
         order by c.id, o.responded_at desc`;
      const tot = (await tx.execute(sql`with h as (${base}) select count(*)::int as n, round(avg(days)::numeric, 1)::float as avg, round((percentile_cont(0.5) within group (order by days))::numeric, 1)::float as median from h`)).rows[0] as { n: number; avg: number | null; median: number | null };
      const hires = (await tx.execute(sql`with h as (${base}) select * from h order by "hiredAt" desc limit 100`)).rows;
      return { averageDays: tot.avg, medianDays: tot.median, totalHires: tot.n, hires };
    });
    res.json(out);
  }));

  r.get("/sources", h(async (req, res) => {
    const q = z.object({ dateRange: RANGE }).safeParse(req.query);
    if (!q.success) return badRequest(res, q.error);
    const ctx = ctxOf(req);
    const days = q.data.dateRange === "all" ? null : Number(q.data.dateRange);
    const rows = await withTenant(ctx, async (tx) => (await tx.execute(sql`
      select coalesce(nullif(source, ''), 'unknown') as source, count(*)::int as candidates, count(*) filter (where status = 'offer_accepted')::int as hires
        from app.candidates where account_id = ${ctx.accountId}::uuid and deleted_at is null and (${days}::int is null or created_at >= now() - make_interval(days => ${days}::int))
       group by 1 order by 2 desc limit 50`)).rows);
    res.json(rows);
  }));
  return r;
}
