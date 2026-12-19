import { z } from "zod";
import { CANDIDATE_STATUSES } from "../../shared/app-constants";

/** Emails a workflow may send by itself (invitations and offers carry personal links, so they are only sent by the buttons that create them). */
export const WORKFLOW_EMAILS = ["welcome", "rejection", "talent_pool", "assessment", "onboarding"] as const;
export const WORKFLOW_STATUSES = ["application_submitted", "assessment_sent", "assessment_completed"] as const;
export const WORKFLOW_TRIGGERS = ["candidate_status_change", "interview_scheduled", "interview_completed", "manual"] as const;
export const MAX_WAIT_MINUTES = 43_200; // 30 days
export const MAX_STEPS = 20;

export const stepSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("send_email"), template: z.enum(WORKFLOW_EMAILS) }).strict(),
  z.object({ type: z.literal("notify_slack"), text: z.string().trim().min(1).max(300) }).strict(),
  z.object({ type: z.literal("update_status"), status: z.enum(WORKFLOW_STATUSES) }).strict(),
  z.object({ type: z.literal("wait"), minutes: z.number().int().min(1).max(MAX_WAIT_MINUTES) }).strict(),
  z.object({ type: z.literal("condition"), field: z.enum(["jobId", "status", "source"]), op: z.enum(["equals", "not_equals"]), value: z.string().max(100) }).strict(),
]);
export type Step = z.infer<typeof stepSchema>;

const triggerConfig = z.object({ toStatus: z.enum(CANDIDATE_STATUSES).optional(), jobId: z.string().uuid().optional() }).strict();

const base = z.object({
  name: z.string().trim().min(1).max(200),
  description: z.string().trim().max(1000).nullish(),
  isActive: z.boolean().default(false),
  triggerType: z.enum(WORKFLOW_TRIGGERS),
  triggerConfig: triggerConfig.default({}),
  steps: z.array(stepSchema).min(1).max(MAX_STEPS),
}).strict();

const check = (v: { triggerType?: string; triggerConfig?: { toStatus?: string }; steps?: Step[] }, ctx: z.RefinementCtx) => {
  if (v.triggerConfig?.toStatus && v.triggerType !== "candidate_status_change") ctx.addIssue({ code: "custom", path: ["triggerConfig", "toStatus"], message: "A status only applies to the status-change trigger" });
  const mails = (v.steps ?? []).filter((x) => x.type === "send_email") as Array<{ template: string }>;
  if (mails.length > 3 || new Set(mails.map((x) => x.template)).size !== mails.length) ctx.addIssue({ code: "custom", path: ["steps"], message: "At most three email steps, each with a different email" });
  if ((v.steps ?? []).reduce((n, s) => n + (s.type === "wait" ? s.minutes : 0), 0) > 2 * MAX_WAIT_MINUTES) ctx.addIssue({ code: "custom", path: ["steps"], message: "Waits add up to more than 60 days" });
};
export const createWorkflowSchema = base.superRefine(check);
export const updateWorkflowSchema = base.partial().superRefine(check);

/** {{candidateName}} and {{jobTitle}} in a Slack step. */
export function renderText(t: string, v: { candidateName: string; jobTitle: string }): string {
  return t.replace(/\{\{\s*(candidateName|jobTitle)\s*\}\}/g, (_m, k: "candidateName" | "jobTitle") => v[k]);
}
