// Single source for closed value sets. The SQL CHECK constraints in supabase/migrations must match these;
// tests/integration/constants-drift.test.ts fails if they drift.

export const MEMBER_ROLES = ["admin", "ceo", "coo", "director", "projectManager", "hiringManager"] as const;
export const INVITABLE_ROLES = ["ceo", "coo", "director", "projectManager", "hiringManager"] as const;
export const MEMBER_STATUSES = ["active", "suspended"] as const;
export const ACCOUNT_STATUSES = ["active", "suspended"] as const;
export const INVITATION_STATUSES = ["pending", "accepted", "expired", "cancelled"] as const;

export const JOB_STATUSES = ["draft", "review", "active", "closed"] as const;
export const CANDIDATE_STATUSES = [
  "application_submitted", "assessment_sent", "assessment_completed", "interview_1_sent",
  "interview_1_scheduled", "interview_1_completed", "interview_2_scheduled", "interview_2_completed",
  "talent_pool", "offer_sent", "offer_accepted", "rejected",
] as const;
/** Candidates who have finished interviews or been decided: shown on the Executive Review screen instead of the screener. */
export const REVIEW_STATUSES = ["interview_1_completed", "interview_2_completed", "talent_pool", "offer_sent", "offer_accepted", "rejected"] as const;
export const FINAL_DECISIONS = ["pending", "offer", "talent_pool", "rejected"] as const;
export const INTERVIEW_TYPES = ["phone", "video", "onsite"] as const;
export const INTERVIEW_STATUSES = ["pending", "scheduled", "completed", "no_show", "cancelled"] as const;
export const EVALUATION_RATINGS = ["Strong Hire", "Hire", "Neutral", "Do Not Hire", "Strong Do Not Hire"] as const;
export const EVALUATION_CRITERIA = ["technical", "communication", "problem_solving", "cultural_fit", "leadership"] as const;
export const OFFER_STATUSES = ["draft", "sent", "accepted", "declined", "expired"] as const;
export const OFFER_PERIODS = ["hour", "day", "month", "year", "one_time"] as const;

export const WORKFLOW_TRIGGERS = ["candidate_status_change", "interview_scheduled", "interview_completed", "manual", "scheduled"] as const;
export const WORKFLOW_EXECUTION_STATUSES = ["running", "completed", "failed", "cancelled"] as const;
export const WORKFLOW_ACTIONS = ["send_email", "update_status", "create_interview", "notify_slack", "update_crm", "wait", "condition"] as const;
export const WORKFLOW_STEP_STATUSES = ["pending", "running", "completed", "failed", "skipped"] as const;

export const NOTIFICATION_TYPES = [
  "interview_scheduled", "offer_sent", "offer_accepted", "offer_rejected", "job_posted",
  "new_application", "candidate_status_changed", "interview_evaluated", "interview_reassigned",
] as const;
export const OUTBOX_TYPES = ["email", "slack"] as const;
export const OUTBOX_STATUSES = ["pending", "processing", "processed", "failed", "dead"] as const;
export const EMAIL_TEMPLATE_KEYS = ["welcome", "interview_invitation", "interview_confirmation", "rejection", "talent_pool", "offer", "assessment", "onboarding", "direct"] as const;
export const EMAIL_LOG_STATUSES = ["pending", "sent", "failed"] as const;

export const INTEGRATION_PROVIDERS = [
  "ghl", "airtable", "google-sheets", "google-calendar", "gmail", "slack", "openrouter",
  "calendly", "hipeople", "linkedin", "onlinejobs", "hubspot", "pipedrive",
] as const;
export const INTEGRATION_KINDS = ["builtin", "custom", "crm", "ats", "ai", "notification"] as const;
export const INTEGRATION_STATUSES = ["connected", "disconnected", "error"] as const;
export const SYNC_DIRECTIONS = ["one-way", "two-way"] as const;
export const JOB_PLATFORM_STATUSES = ["pending", "posted", "failed"] as const;

/** Lower is more powerful. Must match app.role_rank() in SQL (checked by the drift test). */
export const ROLE_RANK: Record<(typeof MEMBER_ROLES)[number], number> = {
  admin: 1, ceo: 2, coo: 3, director: 4, projectManager: 5, hiringManager: 6,
};
