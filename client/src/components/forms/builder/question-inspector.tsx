import { forwardRef, useId } from "react";
import { Plus, X } from "lucide-react";
import { HAS_OPTIONS, TYPE_BY_ID, isLayout, type FormField } from "../form-types";
import { Group, Row, Segmented, Toggle, area, input, smallBtn } from "./controls";

type Patch = Partial<FormField>;
const WRITTEN: FormField["type"][] = ["text", "email", "phone", "textarea", "number", "url", "select"];
const OPS = [
  { value: "equals", label: "is" }, { value: "notEquals", label: "is not" }, { value: "contains", label: "contains" }, { value: "empty", label: "is empty" },
] as const;

/** Everything about the selected question. Only the settings that do something for its type are shown. */
const QuestionInspector = forwardRef<HTMLInputElement, { field: FormField; others: FormField[]; locked: boolean; labelError: string | null; onChange: (p: Patch) => void }>(
  function QuestionInspector({ field: f, others, locked, labelError, onChange }, labelRef) {
    const id = useId();
    const info = TYPE_BY_ID[f.type];
    const set = (p: Patch) => onChange(p);
    const setSettings = (p: NonNullable<FormField["settings"]>) => onChange({ settings: { ...f.settings, ...p } });
    const num = (v: string) => (v === "" ? undefined : Number(v));
    const opts = f.options ?? [];
    const setOpt = (i: number, v: string) => set({ options: opts.map((o, j) => (j === i ? v : o)) });
    const when = f.settings?.showWhen;
    const askable = others.filter((o) => !isLayout(o.type));
    const layout = isLayout(f.type);

    if (f.type === "pagebreak") {
      return <p className="text-[14px] leading-relaxed text-[var(--lp-ink-2)]">A page break splits the form into steps. Applicants see one page at a time and move on with a Next button. Drag it, or use the arrows on the sheet, to choose where the next page starts.</p>;
    }
    return (
      <fieldset disabled={locked} className="space-y-5">
        <Row label={f.type === "section" ? "Heading" : "Question"} htmlFor={`${id}-l`} error={labelError}>
          <input id={`${id}-l`} ref={labelRef} className={`${input} ${labelError ? "border-[var(--lp-signal)]" : ""}`} value={f.label} maxLength={300} onChange={(e) => set({ label: e.target.value })} aria-invalid={!!labelError || undefined} />
        </Row>
        <Row label={f.type === "section" ? "Line of explanation" : "Help text"} htmlFor={`${id}-d`} hint={layout ? undefined : "Shown under the question, in smaller type."}>
          <textarea id={`${id}-d`} rows={2} className={area} value={f.description ?? ""} maxLength={1000} onChange={(e) => set({ description: e.target.value || undefined })} />
        </Row>

        {!layout && <Toggle label="Required" hint="Applicants cannot continue without answering." checked={f.required} onChange={(v) => set({ required: v })} />}

        {HAS_OPTIONS.includes(f.type) && (
          <Group title="Choices" hint="Applicants pick from these, in this order.">
            <ul className="space-y-2">
              {opts.map((o, i) => (
                <li key={i} className="flex items-center gap-1.5">
                  <input aria-label={`Choice ${i + 1}`} className={input} value={o} maxLength={200} onChange={(e) => setOpt(i, e.target.value)}
                    onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); set({ options: [...opts.slice(0, i + 1), "", ...opts.slice(i + 1)] }); setTimeout(() => (e.currentTarget.closest("ul")?.querySelectorAll("input")[i + 1] as HTMLInputElement | undefined)?.focus(), 0); } }} />
                  <button type="button" aria-label={`Remove choice ${i + 1}`} disabled={opts.length <= 1} className={`${smallBtn} !w-8 shrink-0 !px-0`} onClick={() => set({ options: opts.filter((_, j) => j !== i) })}><X aria-hidden className="h-4 w-4" /></button>
                </li>
              ))}
            </ul>
            <button type="button" className={`${smallBtn} -ml-1`} onClick={() => set({ options: [...opts, `Option ${opts.length + 1}`] })}><Plus aria-hidden className="h-4 w-4" />Add a choice</button>
          </Group>
        )}

        {!layout && f.type !== "file" && (f.type === "text" || f.type === "email" || f.type === "phone" || f.type === "textarea" || f.type === "number" || f.type === "url" || f.type === "select") && (
          <Row label={f.type === "select" ? "Prompt" : "Placeholder"} htmlFor={`${id}-p`} hint="The faint text inside the empty answer box.">
            <input id={`${id}-p`} className={input} value={f.placeholder ?? ""} maxLength={300} onChange={(e) => set({ placeholder: e.target.value || undefined })} />
          </Row>
        )}

        {f.type === "textarea" && (
          <Row label="Height of the answer box" htmlFor={`${id}-r`} hint="In lines of text.">
            <input id={`${id}-r`} type="number" min={2} max={20} className={`${input} w-28`} value={f.settings?.rows ?? 4} onChange={(e) => setSettings({ rows: Math.max(1, Math.min(50, Number(e.target.value) || 4)) })} />
          </Row>
        )}
        {(f.type === "text" || f.type === "textarea") && (
          <Group title="Length" hint="Leave empty for no limit.">
            <div className="grid grid-cols-2 gap-3">
              <Row label="At least" htmlFor={`${id}-mn`}><input id={`${id}-mn`} type="number" min={0} className={input} value={f.validation?.minLength ?? ""} onChange={(e) => set({ validation: { ...f.validation, minLength: num(e.target.value) } })} /></Row>
              <Row label="At most" htmlFor={`${id}-mx`}><input id={`${id}-mx`} type="number" min={0} className={input} value={f.validation?.maxLength ?? ""} onChange={(e) => set({ validation: { ...f.validation, maxLength: num(e.target.value) } })} /></Row>
            </div>
          </Group>
        )}
        {f.type === "number" && (
          <Group title="Allowed range" hint="Leave empty for no limit.">
            <div className="grid grid-cols-2 gap-3">
              <Row label="Lowest" htmlFor={`${id}-nmin`}><input id={`${id}-nmin`} type="number" className={input} value={f.validation?.min ?? ""} onChange={(e) => set({ validation: { ...f.validation, min: num(e.target.value) } })} /></Row>
              <Row label="Highest" htmlFor={`${id}-nmax`}><input id={`${id}-nmax`} type="number" className={input} value={f.validation?.max ?? ""} onChange={(e) => set({ validation: { ...f.validation, max: num(e.target.value) } })} /></Row>
            </div>
          </Group>
        )}
        {f.type === "rating" && (
          <Row label="Number of stars" htmlFor={`${id}-st`}>
            <input id={`${id}-st`} type="number" min={2} max={10} className={`${input} w-28`} value={f.settings?.max ?? 5} onChange={(e) => setSettings({ min: 1, max: Math.max(2, Math.min(10, Number(e.target.value) || 5)) })} />
          </Row>
        )}
        {f.type === "scale" && (
          <Group title="Scale">
            <div className="grid grid-cols-3 gap-3">
              <Row label="From" htmlFor={`${id}-s1`}><input id={`${id}-s1`} type="number" className={input} value={f.settings?.min ?? 0} onChange={(e) => setSettings({ min: Number(e.target.value) || 0 })} /></Row>
              <Row label="To" htmlFor={`${id}-s2`}><input id={`${id}-s2`} type="number" className={input} value={f.settings?.max ?? 10} onChange={(e) => setSettings({ max: Number(e.target.value) || 10 })} /></Row>
              <Row label="Step" htmlFor={`${id}-s3`}><input id={`${id}-s3`} type="number" min={1} className={input} value={f.settings?.step ?? 1} onChange={(e) => setSettings({ step: Math.max(1, Number(e.target.value) || 1) })} /></Row>
            </div>
          </Group>
        )}
        {f.type === "file" && <p className="rounded-[3px] bg-[var(--lp-green-soft)] px-3 py-2.5 text-[13px] leading-relaxed text-[var(--lp-ink-2)]">Applicants attach one PDF of up to 5 MB. It is saved with their application, under Candidates.</p>}

        {WRITTEN.includes(f.type) && f.type !== "select" && (
          <Row label="Starting answer" htmlFor={`${id}-dv`} hint="Filled in for the applicant, who can change it. Usually left empty.">
            <input id={`${id}-dv`} className={input} value={f.defaultValue ?? ""} maxLength={1000} onChange={(e) => set({ defaultValue: e.target.value || undefined })} />
          </Row>
        )}

        {!layout && (
          <Group title="Layout and rules">
            <Segmented legend="Width" value={f.settings?.width ?? "full"} onChange={(v) => setSettings({ width: v })} options={[{ value: "full", label: "Full width" }, { value: "half", label: "Half width" }]} />
            <div>
              <Toggle label="Show only when…" hint="Hide this question until an earlier answer matches." checked={!!when} disabled={askable.length === 0}
                onChange={(on) => onChange({ settings: { ...f.settings, showWhen: on ? { fieldId: askable[0].id, operator: "equals", value: "" } : undefined } })} />
              {when && (
                <div className="mt-3 space-y-2 rounded-[3px] border border-[var(--lp-line)] bg-[var(--lp-paper)] p-3">
                  <select aria-label="Which question to look at" className={input} value={when.fieldId} onChange={(e) => setSettings({ showWhen: { ...when, fieldId: e.target.value } })}>
                    {askable.map((o) => <option key={o.id} value={o.id}>{o.label || "Untitled question"}</option>)}
                    {!askable.some((o) => o.id === when.fieldId) && <option value={when.fieldId}>(a question that was removed)</option>}
                  </select>
                  <div className="grid grid-cols-[7.5rem_1fr] gap-2">
                    <select aria-label="Condition" className={input} value={when.operator} onChange={(e) => setSettings({ showWhen: { ...when, operator: e.target.value as typeof when.operator } })}>
                      {OPS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                    </select>
                    {when.operator !== "empty" && <input aria-label="Value to compare with" className={input} placeholder="this answer" value={when.value ?? ""} onChange={(e) => setSettings({ showWhen: { ...when, value: e.target.value } })} />}
                  </div>
                </div>
              )}
            </div>
          </Group>
        )}
      </fieldset>
    );
  },
);
export default QuestionInspector;
