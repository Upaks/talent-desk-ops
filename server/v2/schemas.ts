import { z } from "zod";

const text = (max: number) => z.string().trim().max(max);
const httpsUrl = (max = 2000) => z.string().trim().max(max).url().refine((v) => v.startsWith("https://"), "must be https");

export const FIELD_TYPES = [
  "text", "email", "phone", "textarea", "number", "select", "multiselect", "radio", "checkbox",
  "file", "date", "time", "datetime", "rating", "scale", "url", "section", "pagebreak",
] as const;

export const fieldSchema = z.object({
  id: z.string().trim().regex(/^[A-Za-z0-9_-]{1,64}$/),
  type: z.enum(FIELD_TYPES),
  label: text(300).min(1),
  description: text(1000).optional(),
  placeholder: text(300).optional(),
  required: z.boolean().default(false),
  defaultValue: text(1000).optional(),
  options: z.array(text(200)).max(200).optional(),
  validation: z.object({
    min: z.number().optional(), max: z.number().optional(),
    minLength: z.number().int().min(0).max(100000).optional(), maxLength: z.number().int().min(0).max(100000).optional(),
    pattern: text(200).optional(),
  }).strict().optional(),
  settings: z.object({
    allowMultiple: z.boolean().optional(), accept: text(200).optional(),
    min: z.number().optional(), max: z.number().optional(), step: z.number().optional(), rows: z.number().int().min(1).max(50).optional(),
    width: z.enum(["full", "half"]).optional(),
    showWhen: z.object({ fieldId: text(64), operator: z.enum(["equals", "notEquals", "contains", "empty"]), value: text(500).optional() }).strict().optional(),
  }).strict().optional(),
}).strict();
export type FormField = z.infer<typeof fieldSchema>;

export const formSettingsSchema = z.object({
  allowAttachments: z.boolean().optional(),
  allowComments: z.boolean().optional(),
  successMessage: text(2000).optional(),
  redirectUrl: httpsUrl().optional(), // https only: never javascript: or data:
  expiryDate: text(40).optional(),
  submissionLimit: z.number().int().positive().max(1_000_000).nullable().optional(),
  notifyOnSubmit: z.boolean().optional(),
  themePreset: z.enum(["default", "minimal", "professional", "warm"]).optional(),
  accentColor: z.string().regex(/^#[0-9a-fA-F]{3,8}$/).optional(),
  colorMode: z.enum(["light", "dark", "system"]).optional(),
  fontFamily: z.enum(["system", "serif", "sans", "mono"]).optional(),
  borderRadius: z.enum(["sharp", "default", "rounded"]).optional(),
}).strict();

const fieldsSchema = z.array(fieldSchema).max(100).refine((f) => new Set(f.map((x) => x.id)).size === f.length, "field ids must be unique");

export const createFormTemplateSchema = z.object({
  name: text(200).min(1),
  description: text(2000).optional(),
  fields: fieldsSchema.refine((f) => f.length >= 1, "at least one field"),
  isDefault: z.boolean().optional().default(false),
  settings: formSettingsSchema.optional().default({}),
}).strict();

export const updateFormTemplateSchema = z.object({
  name: text(200).min(1).optional(),
  description: text(2000).nullable().optional(),
  fields: fieldsSchema.optional(),
  isDefault: z.boolean().optional(),
  settings: formSettingsSchema.optional(),
}).strict();

const jobFields = {
  title: text(300).min(1),
  description: text(50000).nullable().optional(),
  employmentType: text(100).nullable().optional(),
  department: text(200).nullable().optional(),
  urgency: text(50).nullable().optional(),
  skills: z.array(text(100).min(1)).max(100).optional(),
  teamContext: text(5000).nullable().optional(),
  hipeopleLink: httpsUrl().nullable().optional(),
  expressReview: z.boolean().optional(), // no longer used: accepted and ignored so an older open page does not fail
  formTemplateId: z.string().uuid().nullable().optional(),
};

export const createJobSchema = z.object({
  ...jobFields,
  status: z.enum(["draft", "review"]).optional().default("draft"), // publishing goes through POST /jobs/:id/approve
  generateDescription: z.boolean().optional().default(false),
}).strict();

export const updateJobSchema = z.object(jobFields).partial().strict();

export const CONSENT_VERSION = "2026-01";

export const answerValue = z.union([z.string().max(5000), z.number(), z.boolean(), z.null(), z.array(z.string().max(500)).max(100)]);

export const applySchema = z.object({
  name: text(300).min(1),
  email: z.string().trim().toLowerCase().email().max(320),
  phone: text(50).optional(),
  resumePath: z.string().regex(/^[0-9a-f-]{36}\/[0-9a-f-]{36}\.pdf$/).optional(),
  resumeLink: httpsUrl().optional(),
  answers: z.record(z.string().max(64), answerValue).refine((a) => Object.keys(a).length <= 100, "too many answers").default({}),
  consent: z.literal(true),
  captchaToken: z.string().max(4096).optional(),
}).strict();

// ---- candidates ------------------------------------------------------------
import { CANDIDATE_STATUSES } from "../../shared/app-constants";

const candidateFields = {
  jobId: z.string().uuid().nullable().optional(),
  name: text(300).min(1),
  email: z.string().trim().toLowerCase().email().max(320),
  phone: text(50).nullable().optional(),
  location: text(300).nullable().optional(),
  resumeLink: httpsUrl().nullable().optional(),
  source: text(100).nullable().optional(),
  skills: z.array(text(100).min(1)).max(100).optional(),
  experienceYears: z.number().int().min(0).max(80).nullable().optional(),
  expectedSalary: text(100).nullable().optional(),
  notes: text(50000).nullable().optional(),
  status: z.enum(CANDIDATE_STATUSES).optional(),
};

export const createCandidateSchema = z.object(candidateFields).strict();
export const updateCandidateSchema = z.object(candidateFields).partial().strict();

export const assessmentSchema = z.object({
  score: z.number().min(0).max(9999).nullable().optional(),
  percentile: z.number().min(0).max(100).nullable().optional(),
  link: httpsUrl().nullable().optional(),
  completedAt: z.coerce.date().nullable().optional(),
}).strict();

export const createCommentSchema = z.object({
  candidateId: z.string().uuid().optional(),
  jobId: z.string().uuid().optional(),
  body: z.string().trim().min(1).max(10000),
  mentions: z.array(z.string().uuid()).max(50).optional().default([]),
}).strict().refine((c) => (c.candidateId ? 1 : 0) + (c.jobId ? 1 : 0) === 1, "exactly one of candidateId / jobId");

// ---- interviews and evaluations ---------------------------------------------
import { EVALUATION_CRITERIA, EVALUATION_RATINGS, INTERVIEW_STATUSES, INTERVIEW_TYPES } from "../../shared/app-constants";

export const createInterviewSchema = z.object({
  candidateId: z.string().uuid(),
  interviewerId: z.string().uuid().optional(),
  type: z.enum(INTERVIEW_TYPES).default("video"),
  scheduledAt: z.coerce.date().optional(),
  videoUrl: httpsUrl().nullable().optional(),
  notes: text(20000).nullable().optional(),
  /** Email the candidate a confirmation (needs a time and the scheduler's own connected Gmail). The whole save is refused if it cannot be queued. */
  notifyCandidate: z.boolean().optional(),
  /** The scheduler's time zone (IANA name), so the email shows the time the way it was entered. */
  timeZone: z.string().max(64).refine((z) => { try { new Intl.DateTimeFormat("en-GB", { timeZone: z }); return true; } catch { return false; } }, "Unknown time zone").optional(),
}).strict().refine((v) => !v.notifyCandidate || v.scheduledAt, { message: "A confirmation email needs a date and time", path: ["notifyCandidate"] });

export const updateInterviewSchema = z.object({
  interviewerId: z.string().uuid().nullable().optional(),
  type: z.enum(INTERVIEW_TYPES).optional(),
  status: z.enum(INTERVIEW_STATUSES).optional(),
  scheduledAt: z.coerce.date().nullable().optional(),
  videoUrl: httpsUrl().nullable().optional(),
  notes: text(20000).nullable().optional(),
  /** Email the candidate the (new) time. Same rules as when creating: schedulers only, own Gmail, all or nothing. */
  notifyCandidate: z.boolean().optional(),
  timeZone: z.string().max(64).refine((z) => { try { new Intl.DateTimeFormat("en-GB", { timeZone: z }); return true; } catch { return false; } }, "Unknown time zone").optional(),
}).strict();

export const evaluationSchema = z.object({
  overallRating: z.enum(EVALUATION_RATINGS),
  overallComments: text(20000).nullable().optional(),
  scores: z.record(z.enum(EVALUATION_CRITERIA), z.object({ score: z.number().int().min(1).max(5), comment: text(5000).nullable().optional() }).strict()).default({}),
}).strict();

export const calendlyWebhookSchema = z.object({
  event: z.string().max(100),
  payload: z.object({
    uri: z.string().max(500).optional(),
    email: z.string().max(320).optional(),
    event: z.union([z.string().max(500), z.object({ uri: z.string().max(500).optional(), start_time: z.string().optional() }).passthrough()]).optional(),
    scheduled_event: z.object({
      uri: z.string().max(500).optional(), start_time: z.string().max(60).optional(),
      location: z.object({ join_url: z.string().max(2000).optional() }).passthrough().nullable().optional(),
    }).passthrough().optional(),
  }).passthrough(),
}).passthrough();

// ---- offers --------------------------------------------------------------------
import { OFFER_PERIODS } from "../../shared/app-constants";

const offerFields = {
  offerType: text(100).min(1),
  compensationAmount: z.number().min(0).max(1_000_000_000).multipleOf(0.01).nullable().optional(),
  compensationCurrency: z.string().regex(/^[A-Z]{3}$/).nullable().optional(),
  compensationPeriod: z.enum(OFFER_PERIODS).nullable().optional(),
  compensationNotes: text(5000).nullable().optional(),
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((d) => new Date(d + "T00:00:00Z").toISOString().startsWith(d), "Not a real date").nullable().optional(),
  notes: text(20000).nullable().optional(),
  // a link to a contract kept elsewhere (Google Docs, DocuSign ...): https only, no embedded login
  contractLink: text(2000).refine((v) => { try { const u = new URL(v); return u.protocol === "https:" && !u.username && !u.password && /^https:\/\/\S+$/i.test(v); } catch { return false; } }, "Use a full https:// link").nullable().optional(),
};
export const createOfferSchema = z.object({ candidateId: z.string().uuid(), ...offerFields }).strict();
export const updateOfferSchema = z.object(offerFields).partial().strict();
export const sendOfferSchema = z.object({ validDays: z.number().int().min(1).max(30).default(7), sendEmail: z.boolean().default(true) }).strict();
export const respondOfferSchema = z.object({ action: z.enum(["accept", "decline"]) }).strict();
