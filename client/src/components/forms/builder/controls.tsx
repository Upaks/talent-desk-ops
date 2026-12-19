import { useId, type ReactNode } from "react";
import { hintCls } from "@/components/jobs/jobs-ui";

/* Small form controls in the HireOS look, used by the builder's side panels. */

export const input = "lp-focus h-10 w-full rounded-[3px] border border-[var(--lp-line-strong)] bg-[var(--lp-card)] px-3 text-[14px] text-[var(--lp-ink)] placeholder:text-[rgba(107,102,91,0.75)] focus-visible:border-[var(--lp-green)] disabled:cursor-not-allowed disabled:opacity-60";
export const area = `${input} h-auto py-2 leading-relaxed`;
export const smallBtn = "lp-focus inline-flex h-8 items-center justify-center gap-1.5 rounded-[3px] px-2.5 text-[13px] font-medium text-[var(--lp-ink-2)] transition-colors hover:bg-[rgba(22,20,15,0.07)] disabled:opacity-40 disabled:hover:bg-transparent";

export function Row({ label, hint, children, htmlFor, error }: { label: string; hint?: string; children: ReactNode; htmlFor?: string; error?: string | null }) {
  return (
    <div>
      <label htmlFor={htmlFor} className="mb-1.5 block text-[13px] font-medium text-[var(--lp-ink-2)]">{label}</label>
      {children}
      {error ? <p role="alert" className="mt-1.5 text-[12px] text-[var(--lp-signal)]">{error}</p> : hint ? <p className={hintCls}>{hint}</p> : null}
    </div>
  );
}

/** An on/off switch with its label and a line of explanation. */
export function Toggle({ label, hint, checked, onChange, disabled }: { label: string; hint?: string; checked: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  const id = useId();
  return (
    <div className="flex items-start justify-between gap-4">
      <div className="min-w-0">
        <span id={id} className="block text-[14px] font-medium text-[var(--lp-ink)]">{label}</span>
        {hint && <span className="mt-0.5 block text-[12px] leading-relaxed text-[var(--lp-muted)]">{hint}</span>}
      </div>
      <button type="button" role="switch" aria-checked={checked} aria-labelledby={id} disabled={disabled} onClick={() => onChange(!checked)}
        className={`lp-focus relative mt-0.5 h-6 w-11 shrink-0 rounded-full transition-colors disabled:opacity-50 ${checked ? "bg-[var(--lp-green)]" : "bg-[rgba(22,20,15,0.22)]"}`}>
        <span aria-hidden className={`absolute left-0.5 top-0.5 h-5 w-5 rounded-full bg-[var(--lp-card)] shadow transition-transform ${checked ? "translate-x-5" : ""}`} />
      </button>
    </div>
  );
}

/** A few labelled choices, one picked: native radios, so the arrow keys work. */
export function Segmented<T extends string>({ legend, value, onChange, options, disabled }: { legend: string; value: T; onChange: (v: T) => void; options: { value: T; label: string }[]; disabled?: boolean }) {
  const name = useId();
  return (
    <fieldset disabled={disabled}>
      <legend className="mb-1.5 text-[13px] font-medium text-[var(--lp-ink-2)]">{legend}</legend>
      <div className="flex rounded-[3px] border border-[var(--lp-line-strong)] bg-[var(--lp-card)] p-0.5">
        {options.map((o) => (
          <label key={o.value} className="relative min-w-0 flex-1 cursor-pointer">
            <input type="radio" name={name} value={o.value} checked={value === o.value} onChange={() => onChange(o.value)} className="peer sr-only" />
            <span className="block truncate rounded-[2px] px-2 py-1.5 text-center text-[13px] font-medium text-[var(--lp-ink-2)] transition-colors hover:bg-[rgba(22,20,15,0.05)] peer-checked:bg-[var(--lp-green)] peer-checked:text-[var(--lp-paper)] peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-1 peer-focus-visible:outline-[var(--lp-green)] peer-disabled:opacity-50">{o.label}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

export function Group({ title, children, hint }: { title: string; children: ReactNode; hint?: string }) {
  return (
    <section className="space-y-4 border-t border-[var(--lp-line)] pt-5 first:border-t-0 first:pt-0">
      <div>
        <h3 className="text-[13px] font-semibold text-[var(--lp-ink)]">{title}</h3>
        {hint && <p className="mt-0.5 text-[12px] leading-relaxed text-[var(--lp-muted)]">{hint}</p>}
      </div>
      {children}
    </section>
  );
}
