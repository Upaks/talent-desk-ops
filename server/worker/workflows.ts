import { sql } from "drizzle-orm";
import { withWorker, type Tx } from "../tenant/tenant";
import { stepSchema, renderText, type Step } from "../workflows/schema";
import { safeName } from "./outbox";

/** A step that cannot work (for example "Gmail is not connected"): the run stops and says why. What this stretch of the run did (since its last wait) is rolled back. */
class StepFailed extends Error { constructor(m: string, readonly step?: { index: number; step: Step }) { super(m); } }
/** The run no longer makes sense (workflow switched off, candidate gone or moved on). */
class Cancelled extends Error {}

interface Exec { id: string; workflow_id: string; step_index: number; execution_data: { candidateId: string; jobId: string | null; steps: unknown[]; createdBy: string | null; expectedStatus?: string; triggerStatus?: string | null; attempts?: number } }

const MAX_RUN_ATTEMPTS = 5;

async function runOne(tx: Tx, accountId: string, execId: string): Promise<"done" | "waiting" | "skipped"> {
  const e = (await tx.execute(sql`select id::text, workflow_id::text, step_index, execution_data from app.workflow_executions
    where id = ${execId}::uuid and account_id = ${accountId}::uuid and status = 'running' and next_run_at <= now() for update`)).rows[0] as unknown as Exec | undefined;
  if (!e) return "skipped";
  await tx.execute(sql`update app.workflow_executions set locked_at = now() where id = ${execId}::uuid and account_id = ${accountId}::uuid`); // long batches keep their claim
  const wf = (await tx.execute(sql`select trigger_type, is_active from app.workflows where id = ${e.workflow_id}::uuid and account_id = ${accountId}::uuid and deleted_at is null`)).rows[0] as { trigger_type: string; is_active: boolean } | undefined;
  if (!wf || !wf.is_active) throw new Cancelled("The workflow was switched off or deleted");
  const cand = (await tx.execute(sql`select name, status, source, job_id::text as job_id, final_decision from app.candidates
    where id = ${e.execution_data.candidateId}::uuid and account_id = ${accountId}::uuid and deleted_at is null and anonymized_at is null`)).rows[0] as { name: string; status: string; source: string | null; job_id: string | null; final_decision: string } | undefined;
  if (!cand) throw new Cancelled("The candidate is no longer available");
  let expected = e.execution_data.expectedStatus ?? e.execution_data.triggerStatus ?? null;
  if (wf.trigger_type === "candidate_status_change" && e.step_index > 0 && expected && cand.status !== expected) throw new Cancelled("The candidate moved on");
  const steps = (e.execution_data.steps ?? []) as unknown[];
  const job = cand.job_id ? ((await tx.execute(sql`select title from app.jobs where id = ${cand.job_id}::uuid and account_id = ${accountId}::uuid`)).rows[0] as { title: string } | undefined) : undefined;
  let status = cand.status;
  const record = (i: number, step: Step, st: "completed" | "failed" | "skipped", result: string) =>
    tx.execute(sql`insert into app.workflow_execution_steps (account_id, execution_id, step_index, action_type, action_config, status, result, started_at, completed_at)
      values (${accountId}::uuid, ${execId}::uuid, ${i}::int, ${step.type}::text, ${JSON.stringify(step)}::jsonb, ${st}::text, ${JSON.stringify({ note: result })}::jsonb, now(), now())
      on conflict (execution_id, step_index) do update set status = excluded.status, result = excluded.result, completed_at = now()`);

  for (let i = e.step_index; i < steps.length; i++) {
    const parsed = stepSchema.safeParse(steps[i]);
    if (!parsed.success) throw new StepFailed(`Step ${i + 1} is not valid`);
    const step = parsed.data;
    const fail = (m: string) => new StepFailed(m, { index: i, step });
    switch (step.type) {
      case "wait":
        await record(i, step, "completed", `Waiting ${step.minutes} minutes`);
        await tx.execute(sql`update app.workflow_executions set step_index = ${i + 1}::int, next_run_at = now() + make_interval(mins => ${step.minutes}::int), locked_at = null,
          execution_data = execution_data || ${JSON.stringify({ expectedStatus: status, attempts: 0 })}::jsonb where id = ${execId}::uuid and account_id = ${accountId}::uuid`);
        return "waiting";
      case "condition": {
        const actual = step.field === "jobId" ? cand.job_id : step.field === "status" ? status : cand.source;
        const hit = (actual ?? "") === step.value;
        if (step.op === "equals" ? !hit : hit) { await record(i, step, "completed", "Condition not met: the run ended here"); return finish(tx, accountId, execId, "Ended: condition not met"); }
        await record(i, step, "completed", "Condition met");
        break;
      }
      case "send_email": {
        const r = ((await tx.execute(sql`select app.worker_enqueue_email(${step.template}::text, ${e.execution_data.candidateId}::uuid, ${e.execution_data.createdBy}::uuid, ${`wf:${execId}:${i}`}::text) as r`)).rows[0] as { r: string }).r;
        if (r === "candidate_gone") throw new Cancelled("The candidate is no longer available");
        if (r === "duplicate" || r === "candidate_decided") { await record(i, step, "skipped", r === "duplicate" ? "The same email was already sent to this person today" : "The candidate has already been decided"); break; }
        if (r === "rate_limited") throw fail("Too many workflow emails this hour");
        if (r !== "queued") throw fail(r === "gmail_not_connected" ? "The workflow's owner has no connected Gmail" : "The workflow's owner may no longer send email");
        await record(i, step, "completed", "Email queued");
        break;
      }
      case "notify_slack": {
        const text = renderText(step.text, { candidateName: safeName(cand.name), jobTitle: job?.title ?? "a job" });
        await tx.execute(sql`select app.worker_enqueue_slack(${text.slice(0, 400)}::text, ${`wf:${execId}:${i}`}::text)`);
        await record(i, step, "completed", "Slack message queued");
        break;
      }
      case "update_status": {
        const ok = ((await tx.execute(sql`select app.worker_set_candidate_status(${e.execution_data.candidateId}::uuid, ${step.status}::text) as ok`)).rows[0] as { ok: boolean }).ok;
        if (!ok) { await record(i, step, "skipped", "The candidate's stage does not allow this change"); break; }
        status = step.status; expected = status;
        await record(i, step, "completed", `Status set to ${step.status}`);
        break;
      }
    }
  }
  return finish(tx, accountId, execId, null);
}

async function finish(tx: Tx, accountId: string, execId: string, note: string | null): Promise<"done"> {
  await tx.execute(sql`update app.workflow_executions set status = 'completed', completed_at = now(), locked_at = null, error_message = ${note}::text where id = ${execId}::uuid and account_id = ${accountId}::uuid`);
  return "done";
}

/** One pass over due workflow runs. Every run is one transaction: if a step fails, nothing the run did is kept and the run is marked failed. */
export async function processWorkflows(d: { batch?: number; accountIds?: string[] } = {}): Promise<{ completed: number; waiting: number; failed: number; cancelled: number }> {
  const out = { completed: 0, waiting: 0, failed: 0, cancelled: 0 };
  const claimed = await withWorker(null, async (tx) => (await tx.execute(sql`select id::text, account_id::text from app.worker_claim_executions(${d.batch ?? 20}::int)`)).rows as { id: string; account_id: string }[]);
  for (const c of claimed) {
    if (d.accountIds && !d.accountIds.includes(c.account_id)) { await withWorker(c.account_id, (tx) => tx.execute(sql`update app.workflow_executions set locked_at = null where id = ${c.id}::uuid and account_id = ${c.account_id}::uuid`)); continue; }
    const mark = (status: "failed" | "cancelled", msg: string) => withWorker(c.account_id, (tx) => tx.execute(sql`update app.workflow_executions set status = ${status}::text, completed_at = now(), locked_at = null, error_message = ${msg.slice(0, 300)}::text
      where id = ${c.id}::uuid and account_id = ${c.account_id}::uuid and status = 'running'`));
    try {
      const r = await withWorker(c.account_id, (tx) => runOne(tx, c.account_id, c.id));
      if (r === "done") out.completed++; else if (r === "waiting") out.waiting++;
    } catch (e) {
      if (e instanceof Cancelled) { await mark("cancelled", e.message); out.cancelled++; }
      else if (e instanceof StepFailed) {
        await mark("failed", e.message); out.failed++;
        if (e.step) await withWorker(c.account_id, (tx) => tx.execute(sql`insert into app.workflow_execution_steps (account_id, execution_id, step_index, action_type, action_config, status, result, started_at, completed_at)
          values (${c.account_id}::uuid, ${c.id}::uuid, ${e.step!.index}::int, ${e.step!.step.type}::text, ${JSON.stringify(e.step!.step)}::jsonb, 'failed', ${JSON.stringify({ note: e.message })}::jsonb, now(), now())
          on conflict (execution_id, step_index) do update set status = 'failed', result = excluded.result, completed_at = now()`)).catch(() => {});
      }
      else {
        console.error("[worker] workflow run failed:", (e as { name?: string })?.name ?? "error");
        // unexpected (database trouble): try again in 5 minutes, give up after 5 tries
        const gaveUp = await withWorker(c.account_id, async (tx) => ((await tx.execute(sql`update app.workflow_executions set locked_at = null, next_run_at = now() + interval '5 minutes',
          execution_data = execution_data || jsonb_build_object('attempts', coalesce((execution_data->>'attempts')::int, 0) + 1)
          where id = ${c.id}::uuid and account_id = ${c.account_id}::uuid and status = 'running' returning coalesce((execution_data->>'attempts')::int, 0) as n`)).rows[0] as { n: number } | undefined)?.n ?? 0).catch(() => 0);
        if (gaveUp >= MAX_RUN_ATTEMPTS) { await mark("failed", "The run could not be completed").catch(() => {}); out.failed++; }
      }
    }
  }
  return out;
}
