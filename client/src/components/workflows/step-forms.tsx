import { useState } from "react";
import { field, hintCls, labelCls } from "@/components/jobs/jobs-ui";
import { COND_FIELDS, EMAILS, MAX_WAIT_ONE, SET_STATUS, TRIGGERS, statusOptions, type Step } from "./workflow-model";

const sel = "lp-focus h-11 w-full rounded-[3px] border border-[var(--lp-line-strong)] bg-[var(--lp-card)] px-3 text-[15px] text-[var(--lp-ink)]";
const UNITS = [{ k: "minutes", m: 1 }, { k: "hours", m: 60 }, { k: "days", m: 1440 }];
export const ANY = "__any__";

export function TriggerForm({ trigger, setTrigger, toStatus, setToStatus, jobId, setJobId, jobs, disabled }: {
  trigger: string; setTrigger: (v: string) => void; toStatus: string; setToStatus: (v: string) => void; jobId: string; setJobId: (v: string) => void; jobs: { id: string; title: string }[]; disabled: boolean;
}) {
  return (
    <div className="space-y-5">
      <fieldset disabled={disabled}>
        <legend className={labelCls}>What starts it</legend>
        <div className="space-y-2">
          {TRIGGERS.map((t) => (
            <label key={t.key} className={`flex cursor-pointer gap-3 rounded-[4px] border px-3 py-2.5 ${trigger === t.key ? "border-[var(--lp-green)] bg-[var(--lp-green-soft)]" : "border-[var(--lp-line)] bg-[var(--lp-card)] hover:border-[var(--lp-line-strong)]"}`}>
              <input type="radio" name="wf-trigger" checked={trigger === t.key} onChange={() => setTrigger(t.key)} className="mt-1 h-4 w-4 accent-[var(--lp-green)]" />
              <span><span className="block text-[14px] font-medium text-[var(--lp-ink)]">{t.label}</span><span className="block text-[12px] leading-relaxed text-[var(--lp-muted)]">{t.help}</span></span>
            </label>
          ))}
        </div>
      </fieldset>
      {trigger === "candidate_status_change" && (
        <div>
          <label htmlFor="wf-to" className={labelCls}>Only when the new status is</label>
          <select id="wf-to" disabled={disabled} className={sel} value={toStatus} onChange={(e) => setToStatus(e.target.value)}>
            <option value={ANY}>Any status</option>
            {toStatus !== ANY && !statusOptions().some((o) => o.value === toStatus) && <option value={toStatus}>{toStatus}</option>}
            {statusOptions().map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
        </div>
      )}
      <div>
        <label htmlFor="wf-job" className={labelCls}>For which jobs</label>
        <select id="wf-job" disabled={disabled} className={sel} value={jobId} onChange={(e) => setJobId(e.target.value)}>
          <option value={ANY}>All jobs</option>
          {jobs.map((j) => <option key={j.id} value={j.id}>{j.title}</option>)}
          {jobId !== ANY && !jobs.some((j) => j.id === jobId) && <option value={jobId}>A job that is no longer listed</option>}
        </select>
        <p className={hintCls}>Candidates who applied to other jobs are ignored.</p>
      </div>
    </div>
  );
}

export function StepForm({ s, onChange, jobs, disabled, issue }: { s: Step; onChange: (s: Step) => void; jobs: { id: string; title: string }[]; disabled: boolean; issue: string | null }) {
  const [unitK, setUnitK] = useState<string>(s.type === "wait" ? (s.minutes % 1440 === 0 ? "days" : s.minutes % 60 === 0 ? "hours" : "minutes") : "minutes");
  const err = issue ? <p role="alert" className="mt-1.5 text-[13px] text-[var(--lp-signal)]">{issue}</p> : null;
  if (s.type === "send_email") return (
    <div>
      <label htmlFor="st-mail" className={labelCls}>Which email</label>
      <select id="st-mail" disabled={disabled} className={sel} value={s.template} onChange={(e) => onChange({ ...s, template: e.target.value })}>
        {Object.entries(EMAILS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        {!(s.template in EMAILS) && <option value={s.template}>{s.template}</option>}
      </select>
      <p className={hintCls}>Sent to the candidate from the Gmail of the person who made this workflow. If the candidate has already been decided, or got the same email today, it is skipped.</p>
      {err}
    </div>
  );
  if (s.type === "notify_slack") return (
    <div>
      <label htmlFor="st-slack" className={labelCls}>Message</label>
      <textarea id="st-slack" disabled={disabled} rows={4} maxLength={300} value={s.text} onChange={(e) => onChange({ ...s, text: e.target.value })} aria-invalid={!!issue || undefined} className={`${field} !h-auto py-2.5 leading-relaxed`} />
      <div className="mt-1.5 flex flex-wrap items-center gap-2">
        {["{{candidateName}}", "{{jobTitle}}"].map((v) => <button key={v} type="button" disabled={disabled || s.text.length + v.length > 300} onClick={() => onChange({ ...s, text: `${s.text}${s.text && !s.text.endsWith(" ") ? " " : ""}${v}` })} className="lp-focus lp-mono rounded-[3px] border border-[var(--lp-line-strong)] bg-[var(--lp-card)] px-2 py-1 text-[12px] hover:border-[var(--lp-ink)] disabled:opacity-50">{v}</button>)}
        <span className="ml-auto text-[12px] text-[var(--lp-muted)]">{s.text.length} / 300</span>
      </div>
      <p className={hintCls}>The two tags are replaced with the candidate's name and the job title. This needs Slack to be connected under Integrations.</p>
      {err}
    </div>
  );
  if (s.type === "update_status") return (
    <div>
      <label htmlFor="st-status" className={labelCls}>Set the status to</label>
      <select id="st-status" disabled={disabled} className={sel} value={s.status} onChange={(e) => onChange({ ...s, status: e.target.value })}>
        {Object.entries(SET_STATUS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        {!(s.status in SET_STATUS) && <option value={s.status}>{s.status}</option>}
      </select>
      <p className={hintCls}>If the candidate's stage does not allow this change, the step is skipped and the run carries on.</p>
      {err}
    </div>
  );
  if (s.type === "wait") {
    const unit = UNITS.find((u) => u.k === unitK) ?? UNITS[0];
    return (
      <div>
        <span className={labelCls}>Wait for</span>
        <div className="flex gap-2">
          <input aria-label="Amount" disabled={disabled} type="number" min={1} className={`${field} w-28`} value={Math.max(1, Math.round(s.minutes / unit.m))} onChange={(e) => onChange({ ...s, minutes: Math.min(MAX_WAIT_ONE, Math.max(1, Math.round(Number(e.target.value) || 1) * unit.m)) })} />
          <select aria-label="Unit" disabled={disabled} className={`${sel} w-36`} value={unit.k} onChange={(e) => { const nu = UNITS.find((u) => u.k === e.target.value)!; setUnitK(nu.k); onChange({ ...s, minutes: Math.min(MAX_WAIT_ONE, Math.round(s.minutes / unit.m) * nu.m) }); }}>
            {UNITS.map((u) => <option key={u.k} value={u.k}>{u.k}</option>)}
          </select>
        </div>
        <p className={hintCls}>One wait can be up to 30 days. In a workflow that starts when a status changes, the run stops if the candidate moves to a different stage while it waits.</p>
        {err}
      </div>
    );
  }
  return (
    <div>
      <span className={labelCls}>Carry on only if the candidate's</span>
      <div className="grid gap-2 sm:grid-cols-[1fr_7rem]">
        <select aria-label="Field" disabled={disabled} className={sel} value={s.field} onChange={(e) => onChange({ ...s, field: e.target.value, value: "" })}>
          {Object.entries(COND_FIELDS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </select>
        <select aria-label="Condition" disabled={disabled} className={sel} value={s.op} onChange={(e) => onChange({ ...s, op: e.target.value })}>
          <option value="equals">is</option><option value="not_equals">is not</option>
        </select>
      </div>
      <div className="mt-2">
        {s.field === "status" ? (
          <select aria-label="Status" disabled={disabled} className={sel} value={s.value} onChange={(e) => onChange({ ...s, value: e.target.value })}><option value="">Choose a status</option>{statusOptions().map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</select>
        ) : s.field === "jobId" ? (
          <select aria-label="Job" disabled={disabled} className={sel} value={s.value} onChange={(e) => onChange({ ...s, value: e.target.value })}><option value="">Choose a job</option>{jobs.map((j) => <option key={j.id} value={j.id}>{j.title}</option>)}{s.value && !jobs.some((j) => j.id === s.value) && <option value={s.value}>A job that is no longer listed</option>}</select>
        ) : (
          <input aria-label="Source" disabled={disabled} className={field} value={s.value} maxLength={100} placeholder="For example: linkedin" onChange={(e) => onChange({ ...s, value: e.target.value })} />
        )}
      </div>
      <p className={hintCls}>If the candidate does not match, the run ends here. It is not a failure, and the later steps do not run.</p>
      {err}
    </div>
  );
}
