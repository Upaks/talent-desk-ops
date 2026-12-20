import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, Check } from "lucide-react";
import { isLayout, isShown, pagesOf, type FormField, type FormSettings } from "./form-types";
import { useFormTheme } from "./form-theme";
import { Question, type Answer } from "./question-input";

/** The form's own header: title, a line about it, and (on long forms) where the person is. */
export function FormHeader({ name, description, step }: { name: string; description?: string; step?: { at: number; of: number } }) {
  return (
    <header className="mb-7">
      {step && step.of > 1 && (
        <div className="mb-5" aria-label={`Step ${step.at} of ${step.of}`} role="group">
          <div className="flex gap-1.5" aria-hidden>
            {Array.from({ length: step.of }, (_, i) => <span key={i} className="h-1 flex-1 rounded-full" style={{ background: i < step.at ? "var(--f-accent)" : "var(--f-line)" }} />)}
          </div>
          <p className="mt-2 text-[12px] text-[var(--f-muted)]">Step {step.at} of {step.of}</p>
        </div>
      )}
      <h2 className="break-words text-[30px] font-semibold leading-[1.1] tracking-[-0.01em]">{name.trim() || "Untitled form"}</h2>
      {description?.trim() && <p className="mt-2.5 max-w-[60ch] whitespace-pre-line text-[15px] leading-relaxed text-[var(--f-muted)]">{description}</p>}
    </header>
  );
}

/** A section heading inside a form. */
export function SectionHeading({ field }: { field: FormField }) {
  return (
    <div className="pt-3">
      <h3 className="text-[19px] font-semibold leading-snug">{field.label}</h3>
      {field.description && <p className="mt-1 text-[14px] leading-relaxed text-[var(--f-muted)]">{field.description}</p>}
      <div className="mt-3 border-t" style={{ borderColor: "var(--f-line)" }} />
    </div>
  );
}

/** The sheet the form sits on. The look comes from the form's own settings. */
export function FormSheet({ settings, children, className = "", framed = true }: { settings: FormSettings | undefined; children: React.ReactNode; className?: string; framed?: boolean }) {
  const t = useFormTheme(settings);
  const minimal = t.preset === "minimal";
  const tight = t.preset === "professional";
  return (
    <div style={{ ...t.style, background: "var(--f-page)" }} className={`min-h-full ${framed ? (tight ? "p-3 sm:p-6" : "p-3 sm:p-8") : ""} ${className}`}>
      <div className={`mx-auto w-full max-w-[640px] ${minimal ? "" : "border shadow-[0_1px_2px_rgba(22,20,15,0.05)]"} ${tight ? "p-5 sm:p-7" : "p-5 sm:p-9"}`}
        style={{ background: "var(--f-card)", borderColor: "var(--f-line)", borderRadius: "var(--f-radius-lg)", ...(t.preset === "professional" ? { borderTop: "3px solid var(--f-accent)" } : {}) }}>
        {children}
      </div>
    </div>
  );
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export function problem(f: FormField, v: Answer): string | null {
  const unticked = v === false && (f.type === "checkbox" || f.type === "multiselect") && !(f.options?.length); // a single yes/no box
  const empty = v === undefined || v === null || v === "" || (Array.isArray(v) && v.length === 0) || unticked;
  if (empty) return f.required && f.type !== "file" ? (unticked ? "Please tick this box to continue." : "This question needs an answer.") : null;
  if (f.type === "email" && !EMAIL.test(String(v))) return "Enter an email address like name@example.com.";
  if (f.type === "url" && !String(v).startsWith("https://")) return "The link must start with https://";
  if (f.type === "text" || f.type === "textarea") {
    const n = String(v).length;
    if (f.validation?.minLength !== undefined && n < f.validation.minLength) return `Write at least ${f.validation.minLength} characters.`;
    if (f.validation?.maxLength !== undefined && n > f.validation.maxLength) return `Keep it under ${f.validation.maxLength} characters.`;
  }
  if (f.type === "number") {
    const n = Number(v), min = f.validation?.min ?? f.settings?.min, max = f.validation?.max ?? f.settings?.max;
    if (min !== undefined && n < min) return `Enter ${min} or more.`;
    if (max !== undefined && n > max) return `Enter ${max} or less.`;
  }
  return null;
}

/**
 * The form as an applicant meets it: real inputs, "show only when" rules, pages, required checks. Nothing is sent anywhere.
 * (The public application page is separate; this follows the same rules so what you test here is what people get.)
 */
export default function FormPreview({ name, description, fields, settings }: {
  name: string; description?: string; fields: FormField[]; settings?: FormSettings;
}) {
  const pages = useMemo(() => pagesOf(fields), [fields]);
  const starting = () => Object.fromEntries(fields.filter((f) => f.defaultValue).map((f) => [f.id, f.defaultValue as Answer])) as Record<string, Answer>;
  const [answers, setAnswers] = useState<Record<string, Answer>>(starting);
  const [page, setPage] = useState(0);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [done, setDone] = useState(false);
  const top = useRef<HTMLDivElement>(null);
  const at = Math.min(page, Math.max(0, pages.length - 1));
  useEffect(() => { if (page > pages.length - 1) setPage(Math.max(0, pages.length - 1)); }, [pages.length, page]);

  const check = (list: FormField[]) => {
    const e: Record<string, string> = {};
    for (const f of list) { if (isLayout(f.type) || !isShown(f, answers)) continue; const p = problem(f, answers[f.id]); if (p) e[f.id] = p; }
    setErrors(e);
    if (Object.keys(e).length) requestAnimationFrame(() => top.current?.querySelector<HTMLElement>("[role=alert]")?.scrollIntoView({ block: "center", behavior: "smooth" }));
    return Object.keys(e).length === 0;
  };
  const go = (n: number) => { setPage(n); setErrors({}); top.current?.scrollIntoView({ block: "start", behavior: "smooth" }); };
  const redirect = settings?.redirectUrl && settings.redirectUrl.startsWith("https://") ? (() => { try { return new URL(settings.redirectUrl!).host; } catch { return null; } })() : null;

  if (done) {
    return (
      <FormSheet settings={settings}>
        <div className="py-8 text-center" role="status">
          <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-full" style={{ background: "var(--f-accent)", color: "var(--f-accent-on)" }}><Check aria-hidden className="h-7 w-7" /></span>
          <h2 className="mt-5 text-[26px] font-semibold leading-tight">Application received</h2>
          <p className="mx-auto mt-2 max-w-[44ch] whitespace-pre-line text-[15px] leading-relaxed text-[var(--f-muted)]">
            {settings?.successMessage?.trim() || "Thank you for applying. We've received your application and will review it shortly."}
          </p>
          {redirect && <p className="mx-auto mt-3 max-w-[44ch] text-[13px] text-[var(--f-muted)]">A few seconds later, applicants are sent on to {redirect}.</p>}
          <p className="mx-auto mt-6 inline-block rounded-full px-3 py-1 text-[12px]" style={{ background: "var(--f-page)", color: "var(--f-muted)" }}>Preview only. Nothing was sent.</p>
          <div className="mt-5"><button type="button" onClick={() => { setDone(false); setAnswers(starting()); setPage(0); setErrors({}); }} className="text-[14px] font-medium underline underline-offset-4" style={{ color: "var(--f-accent)" }}>Start over</button></div>
        </div>
      </FormSheet>
    );
  }

  const last = at >= pages.length - 1;
  const current = pages[at] ?? [];
  return (
    <FormSheet settings={settings}>
      <div ref={top} className="scroll-mt-4">
        <FormHeader name={name} description={description} step={{ at: at + 1, of: pages.length || 1 }} />
        {pages.length === 0 ? (
          <p className="py-10 text-center text-[14px] text-[var(--f-muted)]">This form has no questions yet.</p>
        ) : (
          <form noValidate onSubmit={(e) => { e.preventDefault(); if (!check(current)) return; if (last) setDone(true); else go(at + 1); }} className="grid grid-cols-1 gap-x-4 gap-y-6 sm:grid-cols-2">
            {current.filter((f) => isShown(f, answers)).map((f) => (
              <div key={f.id} className={f.settings?.width === "half" && !isLayout(f.type) ? "" : "sm:col-span-2"}>
                {f.type === "section" ? <SectionHeading field={f} /> : (
                  <Question field={f} value={answers[f.id]} onChange={(v) => { setAnswers((a) => ({ ...a, [f.id]: v })); if (errors[f.id]) setErrors((e) => { const n = { ...e }; delete n[f.id]; return n; }); }} invalid={!!errors[f.id]} error={errors[f.id]} />
                )}
              </div>
            ))}
            <div className="mt-2 flex items-center justify-between gap-3 border-t pt-5 sm:col-span-2" style={{ borderColor: "var(--f-line)" }}>
              {at > 0 ? (
                <button type="button" onClick={() => go(at - 1)} className="inline-flex h-11 items-center gap-2 border px-4 text-[14px] font-medium" style={{ borderColor: "var(--f-line)", borderRadius: "var(--f-radius)" }}><ArrowLeft aria-hidden className="h-4 w-4" />Back</button>
              ) : <span />}
              <button type="submit" className="inline-flex h-11 items-center gap-2 px-6 text-[14px] font-medium" style={{ background: "var(--f-accent)", color: "var(--f-accent-on)", borderRadius: "var(--f-radius)" }}>
                {last ? "Submit application" : <>Next<ArrowRight aria-hidden className="h-4 w-4" /></>}
              </button>
            </div>
          </form>
        )}
      </div>
    </FormSheet>
  );
}
