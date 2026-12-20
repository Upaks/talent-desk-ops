import { Router, type RequestHandler } from "express";
import multer from "multer";
import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { withPublic } from "../tenant/tenant";
import { validateFile } from "../security/file-upload";
import { applySchema, CONSENT_VERSION, type FormField } from "./schemas";
import { badRequest, h, notFound, uuidSchema } from "./http";

export interface PublicDeps {
  verifyCaptcha: (token: string | undefined, ip: string | undefined) => Promise<boolean>;
  /** Strict per-IP limits (these routes are open to the whole internet). */
  rateLimit: RequestHandler;
  /** Stores a private file in the resumes bucket (service credentials stay inside this function). */
  resumeStore: Pick<import("./resume-store").ResumeStore, "put">;
}

type PublicJob = { account_id: string; company: string; title: string; description: string | null; department: string | null;
  employment_type: string | null; skills: string[]; form_name: string | null; form_fields: FormField[]; form_settings: Record<string, unknown>; application_count: number };

async function loadPublicJob(id: string): Promise<PublicJob | undefined> {
  const r = await withPublic((tx) => tx.execute(sql`select * from app.public_job(${id}::uuid)`));
  return r.rows[0] as PublicJob | undefined;
}

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024, files: 1, fields: 2, fieldSize: 4096 } });

type Answers = Record<string, unknown>;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Is this conditional field currently shown? (evaluated against the other answers, like the form itself does) */
function visible(f: FormField, answers: Answers): boolean {
  const w = f.settings?.showWhen;
  if (!w) return true;
  const v = answers[w.fieldId];
  const asText = Array.isArray(v) ? v.join(",") : v === undefined || v === null ? "" : String(v);
  switch (w.operator) {
    case "equals": return asText === (w.value ?? "");
    case "notEquals": return asText !== (w.value ?? "");
    case "contains": return asText.includes(w.value ?? "");
    case "empty": return asText === "";
  }
}

function validValue(f: FormField, v: unknown): boolean {
  const opts = f.options ?? [];
  const str = typeof v === "string";
  switch (f.type) {
    case "text": case "textarea": case "phone": case "date": case "time": case "datetime":
      if (!str) return false;
      if (f.validation?.minLength !== undefined && (v as string).length < f.validation.minLength) return false;
      if (f.validation?.maxLength !== undefined && (v as string).length > f.validation.maxLength) return false;
      return true;
    case "email": return str && EMAIL_RE.test(v as string);
    case "url": return str && (v as string).startsWith("https://") && (v as string).length <= 2000;
    case "number": case "rating": case "scale": {
      const n = typeof v === "number" ? v : str && (v as string).trim() !== "" ? Number(v) : NaN;
      if (!Number.isFinite(n)) return false;
      const min = f.validation?.min ?? f.settings?.min; const max = f.validation?.max ?? f.settings?.max;
      return (min === undefined || n >= min) && (max === undefined || n <= max);
    }
    case "select": case "radio": return str && opts.includes(v as string);
    case "multiselect": case "checkbox":
      if (typeof v === "boolean") return opts.length === 0;           // single yes/no checkbox
      return Array.isArray(v) && v.every((x) => opts.includes(x));
    default: return false;
  }
}

/** Keep only answers to fields the form really has, check each against its field type, and enforce required fields (hidden conditional fields are ignored). */
export function checkAnswers(fields: FormField[], answers: Answers): { ok: true; clean: Answers } | { ok: false } {
  const clean: Answers = {};
  for (const f of fields) {
    if (f.type === "section" || f.type === "pagebreak" || f.type === "file") continue;
    if (!visible(f, answers)) continue;
    const v = answers[f.id];
    // an unticked single yes/no checkbox counts as no answer: a required one must be ticked
    const unticked = v === false && (f.type === "checkbox" || f.type === "multiselect") && !(f.options?.length);
    const empty = v === undefined || v === null || v === "" || (Array.isArray(v) && v.length === 0) || unticked;
    if (empty) { if (f.required) return { ok: false }; continue; }
    if (!validValue(f, v)) return { ok: false };
    clean[f.id] = v;
  }
  return { ok: true, clean };
}

const PUBLIC_SETTING_KEYS = ["successMessage", "redirectUrl", "themePreset", "accentColor", "colorMode", "fontFamily", "borderRadius"] as const;
const publicSettings = (s: Record<string, unknown>) => Object.fromEntries(PUBLIC_SETTING_KEYS.filter((k) => s[k] !== undefined).map((k) => [k, s[k]]));

/** The form's own closing rules: an expiry date and a maximum number of submissions. */
function formOpen(j: PublicJob): boolean {
  const s = j.form_settings as { expiryDate?: string; submissionLimit?: number | null };
  if (s.expiryDate) { const t = Date.parse(s.expiryDate); if (Number.isFinite(t) && t < Date.now()) return false; }
  if (typeof s.submissionLimit === "number" && j.application_count >= s.submissionLimit) return false;
  return true;
}

export function createPublicRouter(d: PublicDeps) {
  const r = Router();
  r.use((_req, res, next) => { res.setHeader("Cache-Control", "no-store"); next(); });

  // job + the application form it uses (nothing else about the workspace is exposed)
  r.get("/jobs/:id", d.rateLimit, h(async (req, res) => {
    const id = uuidSchema.safeParse(req.params.id);
    if (!id.success) return notFound(res);
    const j = await loadPublicJob(id.data);
    if (!j) return notFound(res);
    res.json({
      company: j.company, title: j.title, description: j.description, department: j.department, employmentType: j.employment_type,
      skills: j.skills, acceptingApplications: formOpen(j), form: { name: j.form_name, fields: j.form_fields, settings: publicSettings(j.form_settings) },
    });
  }));

  // résumé upload: PDF only, stored privately under "<workspace>/<random>.pdf"; the returned path is only usable by this job's workspace
  r.post("/jobs/:id/resume", d.rateLimit, upload.single("resume"), h(async (req, res) => {
    const id = uuidSchema.safeParse(req.params.id);
    if (!id.success) return notFound(res);
    // a bot check on every upload (each one stores up to 5 MB); the form sends the token as a text field next to the file
    if (!(await d.verifyCaptcha(typeof req.body?.captchaToken === "string" ? req.body.captchaToken : undefined, req.ip))) return res.status(400).json({ message: "CAPTCHA verification failed" });
    const j = await loadPublicJob(id.data);
    if (!j || !formOpen(j)) return notFound(res);
    if (!req.file) return res.status(400).json({ message: "No file provided" });
    const v = await validateFile(req.file, req);
    if (!v.valid) return res.status(400).json({ message: v.error ?? "File validation failed" });
    const resumePath = `${j.account_id}/${randomUUID()}.pdf`;
    await d.resumeStore.put(resumePath, req.file.buffer);
    res.status(201).json({ resumePath });
  }));

  r.post("/jobs/:id/apply", d.rateLimit, h(async (req, res) => {
    const id = uuidSchema.safeParse(req.params.id);
    if (!id.success) return notFound(res);
    const body = applySchema.safeParse(req.body);
    if (!body.success) return badRequest(res, body.error);
    if (!(await d.verifyCaptcha(body.data.captchaToken, req.ip))) return res.status(400).json({ message: "CAPTCHA verification failed" });
    const j = await loadPublicJob(id.data);
    if (!j || !formOpen(j)) return notFound(res);
    // a required résumé question needs an uploaded file or a link
    if (j.form_fields.some((f) => f.type === "file" && f.required && visible(f, body.data.answers)) && !body.data.resumePath && !body.data.resumeLink) return res.status(400).json({ message: "Please attach your résumé" });
    const answers = checkAnswers(j.form_fields, body.data.answers);
    if (!answers.ok) return res.status(400).json({ message: "Please complete all required fields" });
    if (JSON.stringify(answers.clean).length > 50_000) return res.status(400).json({ message: "Answers are too long" });
    if (body.data.resumePath && !body.data.resumePath.startsWith(`${j.account_id}/`)) return res.status(400).json({ message: "Please check the details and try again" });
    await withPublic((tx) => tx.execute(sql`select app.public_apply(
      ${id.data}::uuid, ${body.data.name}::text, ${body.data.email}::extensions.citext, ${body.data.phone ?? null}::text,
      ${body.data.resumePath ?? null}::text, ${body.data.resumeLink ?? null}::text, ${JSON.stringify(answers.clean)}::jsonb, ${CONSENT_VERSION}::text)`));
    // same answer whether this was new, a duplicate or silently refused: nothing to enumerate
    res.status(201).json({ message: "Application received" });
  }));

  return r;
}
