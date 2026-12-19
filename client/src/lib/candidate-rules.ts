import { canDecideCandidates, canEditCandidates } from "@/lib/candidate-status";

/** Stages from which a first-round invitation may be sent (the server refuses anything else). */
export const INVITABLE = ["application_submitted", "assessment_sent", "assessment_completed", "interview_1_sent"];
/** Stages that are closed to scheduling and to decisions. */
export const CLOSED_OR_DECIDED = ["talent_pool", "rejected", "offer_sent", "offer_accepted"];

/** Whether the candidate can be sent a booking link at this stage (otherwise only "I will set the time" applies). */
export const canPickTime = (status: string) => INVITABLE.includes(status);

export type CandidateAction = "interview" | "invite" | "schedule" | "talent-pool" | "reject" | "reopen";

/** Which actions this person may take on this candidate right now. The server enforces the same rules. */
export function availableActions(c: { status: string }, role?: string): Record<CandidateAction, boolean> {
  const edit = canEditCandidates(role), decide = canDecideCandidates(role);
  const open = !CLOSED_OR_DECIDED.includes(c.status);
  return {
    interview: edit && open,
    invite: edit && INVITABLE.includes(c.status),
    schedule: edit && open,
    "talent-pool": decide && open,
    reject: decide && open,
    reopen: decide && (c.status === "talent_pool" || c.status === "rejected"),
  };
}
