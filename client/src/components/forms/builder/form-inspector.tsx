import { useId } from "react";
import { ACCENTS, DEFAULT_ACCENT, FONTS, PRESETS, RADII } from "../form-theme";
import type { FormSettings } from "../form-types";
import { Group, Row, Segmented, area, input } from "./controls";

export const validRedirect = (v?: string) => !v || (/^https:\/\//i.test(v) && (() => { try { new URL(v); return true; } catch { return false; } })());

/** Form-level options: what happens after someone applies, when the form closes, and how it looks. */
export default function FormInspector({ settings: s, onChange, locked, redirectError, limitError }: { settings: FormSettings; onChange: (p: Partial<FormSettings>) => void; locked: boolean; redirectError: string | null; limitError: string | null }) {
  const id = useId();
  const accent = s.accentColor ?? DEFAULT_ACCENT;
  return (
    <fieldset disabled={locked} className="space-y-6">
      <Group title="After someone applies">
        <Row label="Thank-you message" htmlFor={`${id}-m`} hint="Shown instead of the standard message. Leave empty to use the standard one.">
          <textarea id={`${id}-m`} rows={3} maxLength={2000} className={area} value={s.successMessage ?? ""} placeholder="Thanks! We'll be in touch within a week." onChange={(e) => onChange({ successMessage: e.target.value || undefined })} />
        </Row>
        <Row label="Send them to a page afterwards" htmlFor={`${id}-r`} hint="Optional. Applicants are sent there a few seconds after applying." error={redirectError}>
          <input id={`${id}-r`} type="url" maxLength={2000} className={`${input} ${redirectError ? "border-[var(--lp-signal)]" : ""}`} placeholder="https://example.com/thanks" value={s.redirectUrl ?? ""} onChange={(e) => onChange({ redirectUrl: e.target.value.trim() || undefined })} aria-invalid={!!redirectError || undefined} />
        </Row>
      </Group>

      <Group title="Stop taking applications" hint="Applies to every job that uses this form. Leave both empty to keep it open.">
        <Row label="Close from" htmlFor={`${id}-e`} hint="The form stops working on this date.">
          <input id={`${id}-e`} type="date" className={input} value={s.expiryDate ?? ""} onChange={(e) => onChange({ expiryDate: e.target.value || undefined })} />
        </Row>
        <Row label="Close after this many applications" htmlFor={`${id}-n`} error={limitError} hint="Counted per job.">
          <input id={`${id}-n`} type="number" min={1} step={1} className={`${input} ${limitError ? "border-[var(--lp-signal)]" : ""}`} placeholder="No limit" value={s.submissionLimit ?? ""} onChange={(e) => onChange({ submissionLimit: e.target.value === "" ? null : Number(e.target.value) })} aria-invalid={!!limitError || undefined} />
        </Row>
      </Group>

      <Group title="Look" hint="Shown here and in the preview. The public application page does not use this look yet.">
        <fieldset>
          <legend className="mb-1.5 text-[13px] font-medium text-[var(--lp-ink-2)]">Style</legend>
          <div className="grid grid-cols-2 gap-2">
            {PRESETS.map((p) => (
              <label key={p.value} className="relative cursor-pointer">
                <input type="radio" name={`${id}-preset`} checked={(s.themePreset ?? "default") === p.value} onChange={() => onChange({ themePreset: p.value })} className="peer sr-only" />
                <span className="block rounded-[3px] border border-[var(--lp-line-strong)] bg-[var(--lp-card)] px-3 py-2 transition-colors hover:border-[var(--lp-ink)] peer-checked:border-[var(--lp-green)] peer-checked:bg-[var(--lp-green-soft)] peer-checked:shadow-[inset_0_0_0_1px_var(--lp-green)] peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-[var(--lp-green)]">
                  <span className="block text-[14px] font-medium leading-tight">{p.name}</span>
                  <span className="mt-0.5 block text-[11px] leading-tight text-[var(--lp-muted)]">{p.hint}</span>
                </span>
              </label>
            ))}
          </div>
        </fieldset>
        <fieldset>
          <legend className="mb-1.5 text-[13px] font-medium text-[var(--lp-ink-2)]">Accent colour</legend>
          <div className="flex flex-wrap items-center gap-2">
            {ACCENTS.map((c) => (
              <label key={c} className="relative cursor-pointer">
                <input type="radio" name={`${id}-accent`} checked={accent.toLowerCase() === c} onChange={() => onChange({ accentColor: c })} className="peer sr-only" aria-label={c} />
                <span className="block h-8 w-8 rounded-full border border-[rgba(22,20,15,0.2)] peer-checked:shadow-[0_0_0_2px_var(--lp-paper),0_0_0_4px_var(--lp-ink)] peer-focus-visible:shadow-[0_0_0_2px_var(--lp-paper),0_0_0_4px_var(--lp-green)]" style={{ background: c }} />
              </label>
            ))}
            <label className="ml-1 flex items-center gap-2 text-[12px] text-[var(--lp-muted)]">
              <input type="color" aria-label="Pick any colour" value={/^#[0-9a-f]{6}$/i.test(accent) ? accent : DEFAULT_ACCENT} onChange={(e) => onChange({ accentColor: e.target.value })} className="h-8 w-8 cursor-pointer rounded-[3px] border border-[var(--lp-line-strong)] bg-transparent p-0.5" />Custom
            </label>
          </div>
        </fieldset>
        <Segmented legend="Colours" value={s.colorMode ?? "light"} onChange={(v) => onChange({ colorMode: v })} options={[{ value: "light", label: "Light" }, { value: "dark", label: "Dark" }, { value: "system", label: "Match device" }]} />
        <Segmented legend="Typeface" value={s.fontFamily ?? "system"} onChange={(v) => onChange({ fontFamily: v })} options={FONTS.map((f) => ({ value: f.value, label: f.name }))} />
        <Segmented legend="Corners" value={s.borderRadius ?? "default"} onChange={(v) => onChange({ borderRadius: v })} options={RADII.map((r) => ({ value: r.value, label: r.name }))} />
      </Group>
    </fieldset>
  );
}
