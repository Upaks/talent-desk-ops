import {
  Type, Mail, Phone, AlignLeft, Hash, ChevronsUpDown, ListChecks, CircleDot, CheckSquare, FileUp, CalendarDays, Clock, CalendarClock,
  Star, SlidersHorizontal, Link2, Heading2, SeparatorHorizontal, type LucideIcon,
} from "lucide-react";
import type { Job } from "@/types";

/* The shapes below mirror what the server stores and validates (server/v2/schemas.ts). Nothing here adds a question type or a setting. */

export type FieldType =
  | "text" | "email" | "phone" | "textarea" | "number" | "select" | "multiselect" | "radio" | "checkbox"
  | "file" | "date" | "time" | "datetime" | "rating" | "scale" | "url" | "section" | "pagebreak";

export interface FormField {
  id: string;
  type: FieldType;
  label: string;
  description?: string;
  placeholder?: string;
  required: boolean;
  defaultValue?: string;
  options?: string[];
  validation?: { min?: number; max?: number; minLength?: number; maxLength?: number; pattern?: string };
  settings?: {
    allowMultiple?: boolean; accept?: string; min?: number; max?: number; step?: number; rows?: number;
    width?: "full" | "half";
    showWhen?: { fieldId: string; operator: "equals" | "notEquals" | "contains" | "empty"; value?: string };
  };
}

export interface FormSettings {
  allowAttachments?: boolean;
  allowComments?: boolean;
  successMessage?: string;
  redirectUrl?: string;
  expiryDate?: string;
  submissionLimit?: number | null;
  notifyOnSubmit?: boolean;
  themePreset?: "default" | "minimal" | "professional" | "warm";
  accentColor?: string;
  colorMode?: "light" | "dark" | "system";
  fontFamily?: "system" | "serif" | "sans" | "mono";
  borderRadius?: "sharp" | "default" | "rounded";
}

export interface FormTemplate {
  id: string;
  name: string;
  description?: string | null;
  fields: FormField[];
  isDefault: boolean;
  settings?: FormSettings;
  createdAt?: string;
  updatedAt?: string;
}

/* ---------- the question types, grouped the way a person looks for them ---------- */

export interface TypeInfo { type: FieldType; label: string; hint: string; Icon: LucideIcon; group: string }

export const TYPE_GROUPS = ["Written answers", "Choices", "Dates and numbers", "Files and links", "Layout"] as const;

export const TYPES: TypeInfo[] = [
  { type: "text", label: "Short answer", hint: "A single line, like a name or a city", Icon: Type, group: "Written answers" },
  { type: "textarea", label: "Long answer", hint: "A paragraph, like a cover note", Icon: AlignLeft, group: "Written answers" },
  { type: "email", label: "Email address", hint: "Checked to look like an email", Icon: Mail, group: "Written answers" },
  { type: "phone", label: "Phone number", hint: "A number to call or text", Icon: Phone, group: "Written answers" },
  { type: "radio", label: "Multiple choice", hint: "Pick one from a short list", Icon: CircleDot, group: "Choices" },
  { type: "checkbox", label: "Checkboxes", hint: "Tick any that apply", Icon: CheckSquare, group: "Choices" },
  { type: "select", label: "Dropdown", hint: "Pick one from a long list", Icon: ChevronsUpDown, group: "Choices" },
  { type: "multiselect", label: "Multi-select", hint: "Pick several from a list", Icon: ListChecks, group: "Choices" },
  { type: "number", label: "Number", hint: "Years of experience, salary…", Icon: Hash, group: "Dates and numbers" },
  { type: "date", label: "Date", hint: "A day, like a start date", Icon: CalendarDays, group: "Dates and numbers" },
  { type: "time", label: "Time", hint: "A time of day", Icon: Clock, group: "Dates and numbers" },
  { type: "datetime", label: "Date and time", hint: "A day and a time together", Icon: CalendarClock, group: "Dates and numbers" },
  { type: "rating", label: "Star rating", hint: "One to five stars", Icon: Star, group: "Dates and numbers" },
  { type: "scale", label: "Scale", hint: "A number on a slider", Icon: SlidersHorizontal, group: "Dates and numbers" },
  { type: "file", label: "Résumé upload", hint: "One PDF, up to 5 MB", Icon: FileUp, group: "Files and links" },
  { type: "url", label: "Website link", hint: "A link that starts with https://", Icon: Link2, group: "Files and links" },
  { type: "section", label: "Section heading", hint: "A title with a line of explanation", Icon: Heading2, group: "Layout" },
  { type: "pagebreak", label: "New page", hint: "Split a long form into steps", Icon: SeparatorHorizontal, group: "Layout" },
];
export const TYPE_BY_ID = Object.fromEntries(TYPES.map((t) => [t.type, t])) as Record<FieldType, TypeInfo>;
export const typeLabel = (t: FieldType) => TYPE_BY_ID[t]?.label ?? t;

export const HAS_OPTIONS: FieldType[] = ["select", "multiselect", "radio", "checkbox"];
/** Layout items are not questions: nothing is answered, nothing can be required. */
export const isLayout = (t: FieldType) => t === "section" || t === "pagebreak";

/* ---------- starting points ---------- */

export const newId = () => `q-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;

/** The same four questions the old builder offered as a default. */
export const STANDARD_FIELDS = (): FormField[] => [
  { id: "name", type: "text", label: "Full name", placeholder: "Your full name", required: true },
  { id: "email", type: "email", label: "Email address", placeholder: "you@example.com", required: true },
  { id: "phone", type: "phone", label: "Phone number", required: false },
  { id: "resume", type: "file", label: "Résumé", required: false, settings: { allowMultiple: false, accept: "application/pdf" } },
];
export const MINIMAL_FIELDS = (): FormField[] => STANDARD_FIELDS().slice(0, 2);

export function makeField(type: FieldType): FormField {
  const info = TYPE_BY_ID[type];
  return {
    id: newId(), type,
    label: type === "section" ? "New section" : type === "pagebreak" ? "Next page" : info.label,
    required: false,
    ...(HAS_OPTIONS.includes(type) ? { options: ["Option 1", "Option 2"] } : {}),
    ...(type === "rating" ? { settings: { min: 1, max: 5 } } : type === "scale" ? { settings: { min: 0, max: 10, step: 1 } } : type === "textarea" ? { settings: { rows: 4 } } : {}),
  };
}

/* ---------- reading a form ---------- */

/** The questions on each page, split at page breaks (empty pages are dropped, like the application page does). */
export function pagesOf(fields: FormField[]): FormField[][] {
  const pages: FormField[][] = [[]];
  for (const f of fields) { if (f.type === "pagebreak") pages.push([]); else pages[pages.length - 1].push(f); }
  return pages.filter((p) => p.length > 0);
}
export const questionCount = (fields: FormField[]) => fields.filter((f) => !isLayout(f.type)).length;

/** Same rule the server and the application page use for "show only when". */
export function isShown(f: FormField, answers: Record<string, unknown>): boolean {
  const w = f.settings?.showWhen;
  if (!w) return true;
  const v = answers[w.fieldId];
  const t = Array.isArray(v) ? v.join(",") : v === undefined || v === null ? "" : String(v);
  switch (w.operator) {
    case "equals": return t === (w.value ?? "");
    case "notEquals": return t !== (w.value ?? "");
    case "contains": return t.includes(w.value ?? "");
    case "empty": return t === "";
  }
  return true;
}

/** Applicants must give a name and an email: the application page refuses to send without them. */
export function missingBasics(fields: FormField[]): string[] {
  const out: string[] = [];
  if (!fields.some((f) => f.id === "name" || f.type === "text")) out.push("a name question");
  if (!fields.some((f) => f.id === "email" || f.type === "email")) out.push("an email question");
  return out;
}

/* ---------- where a form is used ---------- */

type JobLite = Pick<Job, "id" | "title" | "status" | "formTemplateId"> & { jobNumber?: number };

/** A job uses the form it chose; a job that chose none uses the workspace default. */
export function jobsUsing(form: Pick<FormTemplate, "id" | "isDefault">, jobs: JobLite[]): JobLite[] {
  return jobs.filter((j) => j.formTemplateId === form.id || (!j.formTemplateId && form.isDefault));
}
/** "Live" means at least one active job is taking applications with this form right now. */
export const liveJobs = (used: JobLite[]) => used.filter((j) => j.status === "active");
