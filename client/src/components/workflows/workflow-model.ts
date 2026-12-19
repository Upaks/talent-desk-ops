import { useMemo } from "react";
import { useQueries, useQuery } from "@tanstack/react-query";
import { Clock, Filter, Mail, MessageSquare, Tag, type LucideIcon } from "lucide-react";
import { ApiError } from "@/lib/api";
import { getStatusDisplay, statusOptions } from "@/lib/candidate-status";
import { useAuth } from "@/hooks/use-auth";

/* ---- what the server stores (server/workflows/schema.ts is the authority) ---- */
export interface WorkflowRow { id: string; name: string; description: string | null; createdBy: string | null; isActive: boolean; triggerType: string; triggerConfig: Record<string, any>; steps: Step[]; createdAt?: string; updatedAt?: string; version?: number }
export type Step =
  | { type: "send_email"; template: string }
  | { type: "notify_slack"; text: string }
  | { type: "update_status"; status: string }
  | { type: "wait"; minutes: number }
  | { type: "condition"; field: string; op: string; value: string };
export type StepType = Step["type"];

export const MAX_STEPS = 20;
export const MAX_MAILS = 3;
export const MAX_WAIT_ONE = 43_200;
export const MAX_WAIT_TOTAL = 2 * MAX_WAIT_ONE;

export const TRIGGERS: { key: string; label: string; short: string; help: string }[] = [
  { key: "candidate_status_change", label: "When a candidate's status changes", short: "Status changes", help: "Starts when a candidate moves to a new stage. You can limit it to one stage." },
  { key: "interview_scheduled", label: "When an interview is scheduled", short: "Interview scheduled", help: "Starts when an interview is booked for a candidate." },
  { key: "interview_completed", label: "When an interview is finished", short: "Interview finished", help: "Starts when an interview is marked completed." },
  { key: "manual", label: "Only when I run it", short: "Run by hand", help: "Never starts by itself. Someone picks a candidate and runs it." },
];
export const TRIGGER_LABELS: Record<string, string> = Object.fromEntries(TRIGGERS.map((t) => [t.key, t.label]));
export const triggerShort = (k: string) => TRIGGERS.find((t) => t.key === k)?.short ?? k.replace(/_/g, " ");

export const EMAILS: Record<string, string> = { welcome: "Welcome email", rejection: "Rejection email", talent_pool: "Talent pool email", assessment: "Assessment email", onboarding: "Onboarding email" };
export const SET_STATUS: Record<string, string> = { application_submitted: "Application submitted", assessment_sent: "Assessment sent", assessment_completed: "Assessment completed" };

export const STEP_META: Record<StepType, { title: string; blurb: string; icon: LucideIcon }> = {
  send_email: { title: "Send an email", blurb: "Emails the candidate from the workflow owner's Gmail.", icon: Mail },
  notify_slack: { title: "Post to Slack", blurb: "Posts a message in your Slack channel.", icon: MessageSquare },
  update_status: { title: "Set the candidate's status", blurb: "Moves the candidate to an early stage.", icon: Tag },
  wait: { title: "Wait", blurb: "Pauses the run, then carries on.", icon: Clock },
  condition: { title: "Only go on if…", blurb: "Ends the run here unless the candidate matches.", icon: Filter },
};
export const STEP_ORDER: StepType[] = ["send_email", "notify_slack", "update_status", "wait", "condition"];
export const NEW_STEP: Record<StepType, Step> = {
  send_email: { type: "send_email", template: "welcome" }, notify_slack: { type: "notify_slack", text: "{{candidateName}} applied for {{jobTitle}}" },
  update_status: { type: "update_status", status: "assessment_sent" }, wait: { type: "wait", minutes: 60 }, condition: { type: "condition", field: "status", op: "equals", value: "" },
};

export function fmtMinutes(m: number) {
  if (m % 1440 === 0) { const d = m / 1440; return `${d} day${d === 1 ? "" : "s"}`; }
  if (m % 60 === 0) { const h = m / 60; return `${h} hour${h === 1 ? "" : "s"}`; }
  return `${m} minute${m === 1 ? "" : "s"}`;
}
export const COND_FIELDS: Record<string, string> = { status: "Status", source: "Source", jobId: "Job" };

/** One line that says what a step does, for the flow and the list. */
export function stepSummary(s: Step, jobTitle?: (id: string) => string | undefined): string {
  switch (s.type) {
    case "send_email": return EMAILS[s.template] ?? s.template;
    case "notify_slack": return s.text.length > 70 ? `${s.text.slice(0, 70)}…` : s.text;
    case "update_status": return `Set to ${SET_STATUS[s.status] ?? s.status}`;
    case "wait": return `Wait ${fmtMinutes(s.minutes)}`;
    case "condition": {
      const v = s.field === "status" ? getStatusDisplay(s.value).label : s.field === "jobId" ? jobTitle?.(s.value) ?? "that job" : s.value || "…";
      return `${COND_FIELDS[s.field] ?? s.field} ${s.op === "equals" ? "is" : "is not"} ${v}`;
    }
  }
}

/** The same rules the server enforces, so a problem shows up beside the step instead of after Save. */
export function checkSteps(steps: Step[]) {
  const mails = steps.filter((s) => s.type === "send_email").map((s) => (s as { template: string }).template);
  const waitTotal = steps.reduce((n, s) => n + (s.type === "wait" ? s.minutes : 0), 0);
  const stepIssue = (s: Step): string | null =>
    s.type === "notify_slack" && !s.text.trim() ? "Write the message to post."
    : s.type === "condition" && !s.value.trim() ? "Choose or type the value to check."
    : s.type === "send_email" && !(s.template in EMAILS) ? "This email is not available any more."
    : s.type === "update_status" && !(s.status in SET_STATUS) ? "This status cannot be set by a workflow."
    : s.type === "send_email" && mails.filter((m) => m === s.template).length > 1 ? "Each email can be used only once in a workflow."
    : null;
  const known = steps.every((s) => s.type in STEP_META);
  const global = steps.length === 0 ? "Add at least one step."
    : mails.length > MAX_MAILS ? `Use at most ${MAX_MAILS} emails.`
    : waitTotal > MAX_WAIT_TOTAL ? "The waits add up to more than 60 days."
    : !known ? "This workflow has a step this screen cannot edit. Remove it first." : null;
  return { mails: mails.length, waitTotal, stepIssue, global, issues: steps.map(stepIssue) };
}

/* ---- running it ---- */
export interface Execution { id: string; status: string; triggerEntityType?: string | null; triggerEntityId?: string | null; errorMessage: string | null; startedAt: string; completedAt: string | null; nextRunAt: string | null; stepIndex: number; steps: { index: number; type: string; status: string; note: string | null }[] }

export type RunState = "running" | "waiting" | "completed" | "failed" | "cancelled" | "other";
/** A run that is still going and has a later start time is waiting for its next step (that is how the worker stores a wait). */
export function runState(e: Execution): RunState {
  if (e.status === "failed") return "failed";
  if (e.status === "completed") return "completed";
  if (e.status === "cancelled") return "cancelled";
  if (e.status === "waiting") return "waiting";
  if (e.status === "running") return e.nextRunAt && new Date(e.nextRunAt).getTime() > Date.now() ? "waiting" : "running";
  return "other";
}
export const RUN_LABEL: Record<RunState, string> = { running: "Running", waiting: "Waiting", completed: "Completed", failed: "Failed", cancelled: "Stopped", other: "Pending" };
export const isLive = (e: Execution) => ["running", "waiting", "pending"].includes(e.status);

export const errText = (e: unknown) => (e instanceof ApiError ? e.message : "Something went wrong. Please try again.");

export function useWorkflowPermissions() {
  const { user } = useAuth();
  const canManage = ["admin", "ceo", "coo"].includes(user?.role ?? "");
  // the server lets only the creator, an admin or the CEO change how a workflow behaves
  const canEdit = (w: { createdBy: string | null }) => canManage && (w.createdBy === user?.id || ["admin", "ceo"].includes(user?.role ?? ""));
  return { user, canManage, canEdit };
}

export const useWorkflows = () => useQuery<WorkflowRow[]>({ queryKey: ["/api/workflows"], staleTime: 0, refetchOnMount: "always" });

export function useJobTitles() {
  const { data } = useQuery<{ items?: { id: string; title: string }[] } | { id: string; title: string }[]>({ queryKey: ["/api/jobs"] });
  const jobs = Array.isArray(data) ? data : data?.items ?? [];
  const title = useMemo(() => { const m = new Map(jobs.map((j) => [j.id, j.title])); return (id: string) => m.get(id); }, [jobs]);
  return { jobs, title };
}

/** The most recent runs of each workflow (up to the first 30 workflows), so the list can say what needs attention. */
export function useRecentRuns(ids: string[]) {
  const picked = ids.slice(0, 30);
  const qs = useQueries({ queries: picked.map((id) => ({ queryKey: [`/api/workflows/${id}/executions`], staleTime: 30_000, retry: 1 })) });
  const map = new Map<string, { runs: Execution[]; loading: boolean; error: boolean }>();
  picked.forEach((id, i) => map.set(id, { runs: (qs[i].data as Execution[] | undefined) ?? [], loading: qs[i].isLoading, error: qs[i].isError }));
  return map;
}

export const statusLabel = (v: string) => getStatusDisplay(v).label;
export { statusOptions };
