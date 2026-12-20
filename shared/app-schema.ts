// Drizzle definitions for the NEW multi-tenant schema (Postgres schema "app").
// DDL is owned by supabase/migrations/*.sql (hand-written). This file is for types and queries only:
// never run drizzle-kit push against it. Capability-token hash columns, integration_secrets, context_keys
// and webhook_events are intentionally absent: the app role cannot read them (see migrations 0003/0005).
import {
  pgSchema, uuid, text, boolean, integer, smallint, bigint, jsonb, timestamp, date, numeric, inet, customType,
} from "drizzle-orm/pg-core";

const citext = customType<{ data: string }>({ dataType: () => "extensions.citext" });
const ts = (name: string) => timestamp(name, { withTimezone: true, mode: "date" });

export const app = pgSchema("app");

export const profiles = app.table("profiles", {
  id: uuid("id").primaryKey(),
  email: citext("email").notNull(),
  fullName: text("full_name"),
  avatarPath: text("avatar_path"),
  createdAt: ts("created_at").notNull().defaultNow(),
  updatedAt: ts("updated_at").notNull().defaultNow(),
});

export const accounts = app.table("accounts", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  ownerId: uuid("owner_id").notNull(),
  status: text("status").notNull().default("active"),
  nextJobNumber: integer("next_job_number").notNull().default(1),
  createdAt: ts("created_at").notNull().defaultNow(),
  updatedAt: ts("updated_at").notNull().defaultNow(),
  deletedAt: ts("deleted_at"),
});

export const accountMembers = app.table("account_members", {
  id: uuid("id").primaryKey().defaultRandom(),
  accountId: uuid("account_id").notNull(),
  userId: uuid("user_id").notNull(),
  role: text("role").notNull(),
  status: text("status").notNull().default("active"),
  invitedBy: uuid("invited_by"),
  joinedAt: ts("joined_at").notNull().defaultNow(),
});

export const invitations = app.table("invitations", {
  id: uuid("id").primaryKey().defaultRandom(),
  accountId: uuid("account_id").notNull(),
  email: citext("email").notNull(),
  role: text("role").notNull(),
  invitedBy: uuid("invited_by"),
  status: text("status").notNull().default("pending"),
  createdAt: ts("created_at").notNull().defaultNow(),
  expiresAt: ts("expires_at").notNull(),
  acceptedAt: ts("accepted_at"),
  acceptedBy: uuid("accepted_by"),
});

export const formTemplates = app.table("form_templates", {
  id: uuid("id").primaryKey().defaultRandom(),
  accountId: uuid("account_id").notNull(),
  name: text("name").notNull(),
  description: text("description"),
  fields: jsonb("fields").notNull().default([]),
  settings: jsonb("settings").notNull().default({}),
  isDefault: boolean("is_default").notNull().default(false),
  createdAt: ts("created_at").notNull().defaultNow(),
  updatedAt: ts("updated_at").notNull().defaultNow(),
  deletedAt: ts("deleted_at"),
});

export const jobs = app.table("jobs", {
  id: uuid("id").primaryKey().defaultRandom(),
  accountId: uuid("account_id").notNull(),
  jobNumber: integer("job_number").notNull(), // assigned by trigger; never sent on insert
  title: text("title").notNull(),
  suggestedTitle: text("suggested_title"),
  description: text("description"),
  employmentType: text("employment_type"),
  department: text("department"),
  urgency: text("urgency"),
  skills: text("skills").array().notNull().default([]),
  teamContext: text("team_context"),
  status: text("status").notNull().default("draft"),
  hipeopleLink: text("hipeople_link"),
  expressReview: boolean("express_review").notNull().default(false),
  submittedBy: uuid("submitted_by"),
  formTemplateId: uuid("form_template_id"),
  postedAt: ts("posted_at"),
  closedAt: ts("closed_at"),
  createdAt: ts("created_at").notNull().defaultNow(),
  updatedAt: ts("updated_at").notNull().defaultNow(),
  deletedAt: ts("deleted_at"),
});

export const jobPlatforms = app.table("job_platforms", {
  id: uuid("id").primaryKey().defaultRandom(),
  accountId: uuid("account_id").notNull(),
  jobId: uuid("job_id").notNull(),
  platform: text("platform").notNull(),
  externalJobId: text("external_job_id"),
  postUrl: text("post_url"),
  status: text("status").notNull().default("pending"),
  errorMessage: text("error_message"),
  createdAt: ts("created_at").notNull().defaultNow(),
  updatedAt: ts("updated_at").notNull().defaultNow(),
});

export const candidates = app.table("candidates", {
  id: uuid("id").primaryKey().defaultRandom(),
  accountId: uuid("account_id").notNull(),
  jobId: uuid("job_id"),
  name: text("name").notNull(),
  email: citext("email").notNull(),
  phone: text("phone"),
  location: text("location"),
  resumePath: text("resume_path"), // storage key under "<account_id>/", never a URL
  resumeLink: text("resume_link"), // external https link, display only, never fetched
  source: text("source"),
  status: text("status").notNull().default("application_submitted"),
  finalDecision: text("final_decision").notNull().default("pending"),
  finalDecidedBy: uuid("final_decided_by"),
  finalDecidedAt: ts("final_decided_at"),
  lastInterviewAt: ts("last_interview_at"),
  ghlContactId: text("ghl_contact_id"),
  skills: text("skills").array().notNull().default([]),
  experienceYears: smallint("experience_years"),
  expectedSalary: text("expected_salary"),
  notes: text("notes"),
  applicationData: jsonb("application_data").notNull().default({}),
  matchScore: smallint("match_score"),
  parsedResume: jsonb("parsed_resume"),
  consentGivenAt: ts("consent_given_at"),
  consentVersion: text("consent_version"),
  retentionUntil: ts("retention_until"),
  anonymizedAt: ts("anonymized_at"),
  createdAt: ts("created_at").notNull().defaultNow(),
  updatedAt: ts("updated_at").notNull().defaultNow(),
  deletedAt: ts("deleted_at"),
});

export const candidateAssessments = app.table("candidate_assessments", {
  id: uuid("id").primaryKey().defaultRandom(),
  accountId: uuid("account_id").notNull(),
  candidateId: uuid("candidate_id").notNull(),
  provider: text("provider").notNull().default("hipeople"),
  score: numeric("score", { precision: 6, scale: 2 }),
  percentile: numeric("percentile", { precision: 5, scale: 2 }),
  link: text("link"),
  completedAt: ts("completed_at"),
  createdAt: ts("created_at").notNull().defaultNow(),
  updatedAt: ts("updated_at").notNull().defaultNow(),
});

export const interviews = app.table("interviews", {
  id: uuid("id").primaryKey().defaultRandom(),
  accountId: uuid("account_id").notNull(),
  candidateId: uuid("candidate_id").notNull(),
  interviewerId: uuid("interviewer_id"),
  type: text("type").notNull().default("video"),
  status: text("status").notNull().default("pending"),
  scheduledAt: ts("scheduled_at"),
  conductedAt: ts("conducted_at"),
  videoUrl: text("video_url"),
  externalEventId: text("external_event_id"),
  notes: text("notes"),
  createdAt: ts("created_at").notNull().defaultNow(),
  updatedAt: ts("updated_at").notNull().defaultNow(),
});

export const evaluations = app.table("evaluations", {
  id: uuid("id").primaryKey().defaultRandom(),
  accountId: uuid("account_id").notNull(),
  interviewId: uuid("interview_id").notNull(),
  evaluatorId: uuid("evaluator_id"),
  overallRating: text("overall_rating"),
  overallComments: text("overall_comments"),
  createdAt: ts("created_at").notNull().defaultNow(),
  updatedAt: ts("updated_at").notNull().defaultNow(),
});

export const evaluationScores = app.table("evaluation_scores", {
  accountId: uuid("account_id").notNull(),
  evaluationId: uuid("evaluation_id").notNull(),
  criterion: text("criterion").notNull(),
  score: smallint("score").notNull(),
  comment: text("comment"),
});

export const offers = app.table("offers", {
  id: uuid("id").primaryKey().defaultRandom(),
  accountId: uuid("account_id").notNull(),
  candidateId: uuid("candidate_id").notNull(),
  offerType: text("offer_type"),
  compensationAmount: numeric("compensation_amount", { precision: 12, scale: 2 }),
  compensationCurrency: text("compensation_currency"),
  compensationPeriod: text("compensation_period"),
  compensationNotes: text("compensation_notes"),
  startDate: date("start_date"),
  status: text("status").notNull().default("draft"),
  sentAt: ts("sent_at"),
  expiresAt: ts("expires_at"),
  respondedAt: ts("responded_at"),
  contractPath: text("contract_path"),
  contractLink: text("contract_link"),
  approvedBy: uuid("approved_by"),
  approvedAt: ts("approved_at"),
  notes: text("notes"),
  createdAt: ts("created_at").notNull().defaultNow(),
  updatedAt: ts("updated_at").notNull().defaultNow(),
});

export const comments = app.table("comments", {
  id: uuid("id").primaryKey().defaultRandom(),
  accountId: uuid("account_id").notNull(),
  authorId: uuid("author_id"),
  candidateId: uuid("candidate_id"),
  jobId: uuid("job_id"),
  body: text("body").notNull(),
  createdAt: ts("created_at").notNull().defaultNow(),
  updatedAt: ts("updated_at").notNull().defaultNow(),
});

export const commentMentions = app.table("comment_mentions", {
  accountId: uuid("account_id").notNull(),
  commentId: uuid("comment_id").notNull(),
  userId: uuid("user_id").notNull(),
});

export const workflows = app.table("workflows", {
  id: uuid("id").primaryKey().defaultRandom(),
  accountId: uuid("account_id").notNull(),
  name: text("name").notNull(),
  description: text("description"),
  isActive: boolean("is_active").notNull().default(false),
  triggerType: text("trigger_type").notNull(),
  triggerConfig: jsonb("trigger_config").notNull().default({}),
  steps: jsonb("steps").notNull().default([]),
  version: integer("version").notNull().default(1),
  createdBy: uuid("created_by"),
  lastExecutedAt: ts("last_executed_at"),
  createdAt: ts("created_at").notNull().defaultNow(),
  updatedAt: ts("updated_at").notNull().defaultNow(),
  deletedAt: ts("deleted_at"),
});

export const workflowExecutions = app.table("workflow_executions", {
  id: uuid("id").primaryKey().defaultRandom(),
  accountId: uuid("account_id").notNull(),
  workflowId: uuid("workflow_id").notNull(),
  status: text("status").notNull().default("running"),
  triggerEntityType: text("trigger_entity_type"),
  triggerEntityId: uuid("trigger_entity_id"),
  executionData: jsonb("execution_data").notNull().default({}),
  errorMessage: text("error_message"),
  startedAt: ts("started_at").notNull().defaultNow(),
  completedAt: ts("completed_at"),
});

export const workflowExecutionSteps = app.table("workflow_execution_steps", {
  id: uuid("id").primaryKey().defaultRandom(),
  accountId: uuid("account_id").notNull(),
  executionId: uuid("execution_id").notNull(),
  stepIndex: integer("step_index").notNull(),
  actionType: text("action_type").notNull(),
  actionConfig: jsonb("action_config").notNull().default({}),
  status: text("status").notNull().default("pending"),
  result: jsonb("result"),
  errorMessage: text("error_message"),
  startedAt: ts("started_at"),
  completedAt: ts("completed_at"),
});

export const notifications = app.table("notifications", {
  id: uuid("id").primaryKey().defaultRandom(),
  accountId: uuid("account_id").notNull(),
  actorId: uuid("actor_id"),
  type: text("type").notNull(),
  title: text("title").notNull(),
  message: text("message"),
  link: text("link"),
  metadata: jsonb("metadata").notNull().default({}),
  createdAt: ts("created_at").notNull().defaultNow(),
});

export const notificationReads = app.table("notification_reads", {
  accountId: uuid("account_id").notNull(),
  notificationId: uuid("notification_id").notNull(),
  userId: uuid("user_id").notNull(),
  readAt: ts("read_at").notNull().defaultNow(),
});

export const outbox = app.table("outbox", {
  id: bigint("id", { mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
  accountId: uuid("account_id"),
  type: text("type").notNull(),
  payload: jsonb("payload").notNull().default({}),
  status: text("status").notNull().default("pending"),
  runAfter: ts("run_after").notNull().defaultNow(),
  attempts: integer("attempts").notNull().default(0),
  lockedAt: ts("locked_at"),
  dedupeKey: text("dedupe_key"),
  lastError: text("last_error"),
  createdAt: ts("created_at").notNull().defaultNow(),
});

export const emailLogs = app.table("email_logs", {
  id: bigint("id", { mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
  accountId: uuid("account_id").notNull(),
  recipientEmail: text("recipient_email").notNull(),
  subject: text("subject"),
  template: text("template"),
  status: text("status").notNull().default("pending"),
  error: text("error"),
  sentAt: ts("sent_at"),
  createdAt: ts("created_at").notNull().defaultNow(),
});

export const emailTemplates = app.table("email_templates", {
  id: uuid("id").primaryKey().defaultRandom(),
  accountId: uuid("account_id").notNull(),
  key: text("key").notNull(),
  subject: text("subject").notNull(),
  body: text("body").notNull(),
  recipient: text("recipient"),
  createdAt: ts("created_at").notNull().defaultNow(),
  updatedAt: ts("updated_at").notNull().defaultNow(),
});

export const auditLog = app.table("audit_log", {
  id: bigint("id", { mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
  accountId: uuid("account_id").notNull(),
  actorId: uuid("actor_id"),
  action: text("action").notNull(),
  entityType: text("entity_type"),
  entityId: uuid("entity_id"),
  metadata: jsonb("metadata").notNull().default({}),
  ip: inet("ip"),
  createdAt: ts("created_at").notNull().defaultNow(),
});

// Token columns (booking_slug is public by design; webhook_token_hash is not selectable by the app role).
export const integrations = app.table("integrations", {
  id: uuid("id").primaryKey().defaultRandom(),
  accountId: uuid("account_id").notNull(),
  userId: uuid("user_id"),
  provider: text("provider").notNull(),
  displayName: text("display_name"),
  kind: text("kind").notNull().default("builtin"),
  status: text("status").notNull().default("disconnected"),
  syncDirection: text("sync_direction"),
  isEnabled: boolean("is_enabled").notNull().default(true),
  config: jsonb("config").notNull().default({}),
  bookingSlug: text("booking_slug"),
  lastSyncedAt: ts("last_synced_at"),
  lastSyncStatus: text("last_sync_status"),
  lastError: text("last_error"),
  lastErrorAt: ts("last_error_at"),
  createdAt: ts("created_at").notNull().defaultNow(),
  updatedAt: ts("updated_at").notNull().defaultNow(),
});
