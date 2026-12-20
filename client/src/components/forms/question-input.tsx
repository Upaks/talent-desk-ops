import { useId } from "react";
import { Star, FileUp } from "lucide-react";
import type { FormField } from "./form-types";

/* One question as the applicant sees it. Reads the --f-* variables from useFormTheme, so it matches whatever look the form has. */

export const inputCls = "block w-full border bg-[var(--f-card)] px-3.5 text-[15px] text-[var(--f-ink)] placeholder:text-[color-mix(in_srgb,var(--f-muted)_75%,transparent)] outline-none transition-shadow focus:border-[var(--f-accent)] focus:shadow-[0_0_0_3px_color-mix(in_srgb,var(--f-accent)_25%,transparent)] disabled:cursor-default";
const box = { borderColor: "var(--f-line)", borderRadius: "var(--f-radius)" } as const;

export type Answer = string | number | boolean | string[] | undefined;

function QuestionInput({ id, field, value, onChange, disabled, invalid, onFile }: {
  id: string; field: FormField; value: Answer; onChange: (v: Answer) => void; disabled?: boolean; invalid?: boolean; onFile?: (f: File | undefined) => boolean | void;
}) {
  const f = field;
  const style = { ...box, ...(invalid ? { borderColor: "#c8442b" } : {}) };
  const opts = f.options ?? [];
  const arr = Array.isArray(value) ? value : [];
  const desc = f.description ? `${id}-d` : undefined;
  const common = { id, disabled, "aria-invalid": invalid || undefined, "aria-describedby": desc };

  switch (f.type) {
    case "text": case "email": case "phone": case "url":
      return <input {...common} type={f.type === "email" ? "email" : f.type === "phone" ? "tel" : f.type === "url" ? "url" : "text"} style={style}
        className={`${inputCls} h-11`} placeholder={f.placeholder} value={typeof value === "string" ? value : ""} onChange={(e) => onChange(e.target.value)} />;
    case "number":
      return <input {...common} type="number" style={style} className={`${inputCls} h-11`} placeholder={f.placeholder} min={f.settings?.min} max={f.settings?.max}
        value={value === undefined || value === "" ? "" : String(value)} onChange={(e) => onChange(e.target.value === "" ? "" : Number(e.target.value))} />;
    case "textarea":
      return <textarea {...common} style={style} className={`${inputCls} py-2.5 leading-relaxed`} rows={f.settings?.rows ?? 4} placeholder={f.placeholder}
        value={typeof value === "string" ? value : ""} onChange={(e) => onChange(e.target.value)} />;
    case "date": case "time":
      return <input {...common} type={f.type} style={style} className={`${inputCls} h-11`} value={typeof value === "string" ? value : ""} onChange={(e) => onChange(e.target.value)} />;
    case "datetime":
      return <input {...common} type="datetime-local" style={style} className={`${inputCls} h-11`} value={typeof value === "string" ? value : ""} onChange={(e) => onChange(e.target.value)} />;
    case "select":
      return (
        <select {...common} style={style} className={`${inputCls} h-11 pr-8`} value={typeof value === "string" ? value : ""} onChange={(e) => onChange(e.target.value)}>
          <option value="">{f.placeholder || "Choose one"}</option>
          {opts.map((o) => <option key={o} value={o}>{o}</option>)}
        </select>
      );
    case "radio":
      return (
        <div role="radiogroup" aria-labelledby={`${id}-l`} className="grid gap-2">
          {opts.map((o) => (
            <label key={o} className="flex cursor-pointer items-center gap-3 border px-3.5 py-2.5 text-[15px]" style={{ ...style, ...(value === o ? { borderColor: "var(--f-accent)", boxShadow: "inset 0 0 0 1px var(--f-accent)" } : {}) }}>
              <input type="radio" name={id} disabled={disabled} checked={value === o} onChange={() => onChange(o)} className="h-4 w-4" style={{ accentColor: "var(--f-accent)" }} />{o}
            </label>
          ))}
        </div>
      );
    case "checkbox": case "multiselect": {
      if (opts.length === 0) {
        return (
          <label className="flex cursor-pointer items-center gap-3 text-[15px]">
            <input type="checkbox" disabled={disabled} checked={value === true} onChange={(e) => onChange(e.target.checked)} className="h-4 w-4" style={{ accentColor: "var(--f-accent)" }} />Yes
          </label>
        );
      }
      return (
        <div role="group" aria-labelledby={`${id}-l`} className="grid gap-2">
          {opts.map((o) => {
            const on = arr.includes(o);
            return (
              <label key={o} className="flex cursor-pointer items-center gap-3 border px-3.5 py-2.5 text-[15px]" style={{ ...style, ...(on ? { borderColor: "var(--f-accent)", boxShadow: "inset 0 0 0 1px var(--f-accent)" } : {}) }}>
                <input type="checkbox" disabled={disabled} checked={on} onChange={() => onChange(on ? arr.filter((x) => x !== o) : [...arr, o])} className="h-4 w-4" style={{ accentColor: "var(--f-accent)" }} />{o}
              </label>
            );
          })}
        </div>
      );
    }
    case "rating": {
      const max = Math.max(1, Math.min(10, f.settings?.max ?? 5));
      const n = typeof value === "number" ? value : 0;
      return (
        <div role="radiogroup" aria-labelledby={`${id}-l`} className="flex gap-1">
          {Array.from({ length: max }, (_, i) => i + 1).map((i) => (
            <button key={i} type="button" disabled={disabled} role="radio" aria-checked={n === i} aria-label={`${i} of ${max}`} onClick={() => onChange(n === i ? undefined : i)}
              className="rounded p-1 outline-none focus-visible:shadow-[0_0_0_3px_color-mix(in_srgb,var(--f-accent)_30%,transparent)]">
              <Star aria-hidden className="h-7 w-7" style={{ color: i <= n ? "var(--f-accent)" : "var(--f-line)", fill: i <= n ? "var(--f-accent)" : "transparent" }} />
            </button>
          ))}
        </div>
      );
    }
    case "scale": {
      const min = f.settings?.min ?? 0, max = f.settings?.max ?? 10, step = f.settings?.step ?? 1;
      const n = typeof value === "number" ? value : undefined;
      return (
        <div>
          <input {...common} type="range" min={min} max={max} step={step} value={n ?? min} onChange={(e) => onChange(Number(e.target.value))} className="w-full" style={{ accentColor: "var(--f-accent)" }} />
          <div className="mt-1 flex justify-between text-[12px] text-[var(--f-muted)]"><span>{min}</span><span className="font-medium text-[var(--f-ink)]">{n === undefined ? "Not chosen yet" : n}</span><span>{max}</span></div>
        </div>
      );
    }
    case "file":
      return (
        <label className="relative flex cursor-pointer items-center gap-3 border border-dashed px-4 py-5 text-[14px] text-[var(--f-muted)]" style={style}>
          <FileUp aria-hidden className="h-5 w-5 shrink-0" style={{ color: "var(--f-accent)" }} />
          <span className="min-w-0 flex-1 truncate">{typeof value === "string" && value ? value : "Choose a PDF (up to 5 MB)"}</span>
          <input {...common} type="file" accept=".pdf,application/pdf" className="sr-only" onChange={(e) => { const file = e.target.files?.[0]; if (onFile?.(file) === false) { e.target.value = ""; onChange(undefined); return; } onChange(file?.name); }} />
        </label>
      );
    default:
      return null;
  }
}

/** One question: its label, help line and the input, wired together for screen readers. */
export function Question({ field, value, onChange, disabled, invalid, error, onFile }: {
  field: FormField; value: Answer; onChange: (v: Answer) => void; disabled?: boolean; invalid?: boolean; error?: string; onFile?: (f: File | undefined) => boolean | void;
}) {
  const id = useId();
  return (
    <div>
      <label id={`${id}-l`} htmlFor={id} className="block text-[15px] font-medium leading-snug">
        {field.label}{field.required && <span aria-hidden className="ml-1" style={{ color: "#c8442b" }}>*</span>}
        {field.required && <span className="sr-only"> (required)</span>}
      </label>
      {field.description && <p id={`${id}-d`} className="mt-0.5 text-[13px] leading-relaxed text-[var(--f-muted)]">{field.description}</p>}
      <div className="mt-2"><QuestionInput id={id} field={field} value={value} onChange={onChange} disabled={disabled} invalid={invalid} onFile={onFile} /></div>
      {error && <p role="alert" className="mt-1.5 text-[13px]" style={{ color: "#c8442b" }}>{error}</p>}
    </div>
  );
}
