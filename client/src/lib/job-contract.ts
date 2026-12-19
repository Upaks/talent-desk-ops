import { z } from "zod";
import type { Job } from "@/types";

/**
 * The shape of a job exactly as the server sends it (GET /api/jobs and /api/jobs/:id).
 *
 * One contract, checked in one place (where the data arrives), and mirrored by the `Job` type.
 * Fields a draft may not have yet (description, department, urgency...) are nullable here, because the server allows it.
 * A mismatch is reported to the log for developers; it is never shown to the person using the page, and the
 * screens simply handle the missing pieces.
 */
export const jobContract = z.object({
  id: z.string().uuid(),
  title: z.string(),
  status: z.enum(["draft", "review", "active", "closed"]),
  description: z.string().nullish(),
  suggestedTitle: z.string().nullish(),
  employmentType: z.string().nullish(),
  department: z.string().nullish(),
  urgency: z.string().nullish(),
  skills: z.array(z.string()).nullish(),
  teamContext: z.string().nullish(),
  hipeopleLink: z.string().nullish(),
  expressReview: z.boolean().nullish(),
  submittedBy: z.string().nullish(),
  formTemplateId: z.string().nullish(),
  postedAt: z.string().nullish(),
  candidateCount: z.number().nullish(),
}).passthrough();

/** Returns the problems found (empty when the job matches the contract). */
export function jobContractIssues(job: unknown): string[] {
  const r = jobContract.safeParse(job);
  return r.success ? [] : r.error.issues.map((i) => `${i.path.join(".") || "(job)"} (${i.code})`);
}

/** The text to show where a draft has no description yet. */
export const NO_DESCRIPTION = "No description yet. Edit the job to write one.";

export type { Job };
