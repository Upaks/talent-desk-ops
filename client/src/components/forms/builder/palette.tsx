import { TYPES, TYPE_GROUPS, type FieldType } from "../form-types";

/** Every question type the form can hold, grouped by what it collects. Click to add. */
export default function Palette({ onAdd, disabled, onDone }: { onAdd: (t: FieldType) => void; disabled?: boolean; onDone?: () => void }) {
  return (
    <div className="space-y-5">
      {TYPE_GROUPS.map((g) => (
        <section key={g} aria-label={g}>
          <h3 className="mb-1.5 px-1 text-[12px] font-medium text-[var(--lp-muted)]">{g}</h3>
          <ul className="space-y-0.5">
            {TYPES.filter((t) => t.group === g).map(({ type, label, hint, Icon }) => (
              <li key={type}>
                <button type="button" disabled={disabled} onClick={() => { onAdd(type); onDone?.(); }}
                  className="lp-focus group flex w-full items-center gap-3 rounded-[3px] px-1.5 py-1.5 text-left transition-colors hover:bg-[rgba(22,20,15,0.06)] disabled:opacity-50 disabled:hover:bg-transparent">
                  <span aria-hidden className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[3px] border border-[var(--lp-line)] bg-[var(--lp-card)] text-[var(--lp-ink-2)] transition-colors group-hover:border-[var(--lp-green)] group-hover:text-[var(--lp-green)]"><Icon className="h-4 w-4" /></span>
                  <span className="min-w-0">
                    <span className="block text-[14px] font-medium leading-tight text-[var(--lp-ink)]">{label}</span>
                    <span className="block truncate text-[12px] text-[var(--lp-muted)]">{hint}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
