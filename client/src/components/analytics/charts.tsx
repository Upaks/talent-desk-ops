import { useId, useState } from "react";

export const TRACK = "bg-[rgba(22,20,15,0.06)]";

/** A horizontal bar scaled to `max`. The bar is decoration; the numbers beside it carry the meaning. */
export function HBar({ value, max, className = "bg-[var(--lp-green)]", color, opacity = 1, height = 14 }: { value: number; max: number; className?: string; color?: string; opacity?: number; height?: number }) {
  return (
    <span aria-hidden className={`relative block rounded-[2px] ${TRACK}`} style={{ height }}>
      <span className={`absolute inset-y-0 left-0 rounded-[2px] ${className}`} style={{ width: `${value > 0 && max > 0 ? Math.max((value / max) * 100, 1.5) : 0}%`, opacity, background: color }} />
    </span>
  );
}

export interface Part { key: string; label: string; value: number; color: string; pattern?: boolean }
/** One bar split into parts that add up to the whole, with a legend that names every part and its count. */
export function PartsBar({ parts, total, label }: { parts: Part[]; total: number; label: string }) {
  return (
    <div>
      <div role="img" aria-label={`${label}: ${parts.map((p) => `${p.label} ${p.value}`).join(", ")}`} className={`flex h-[18px] gap-[2px] overflow-hidden rounded-[3px] ${TRACK}`}>
        {parts.filter((p) => p.value > 0).map((p) => (
          <span key={p.key} title={`${p.label}: ${p.value}`} className="h-full first:rounded-l-[3px] last:rounded-r-[3px]" style={{ width: `${(p.value / total) * 100}%`, background: p.pattern ? `repeating-linear-gradient(135deg, ${p.color} 0 3px, transparent 3px 6px)` : p.color, boxShadow: p.pattern ? `inset 0 0 0 1px ${p.color}` : undefined }} />
        ))}
      </div>
      <ul className="mt-3 grid gap-x-5 gap-y-1.5 text-[13px] sm:grid-cols-2">
        {parts.map((p) => (
          <li key={p.key} className="flex items-center gap-2 text-[var(--lp-ink-2)]">
            <span aria-hidden className="h-2.5 w-2.5 shrink-0 rounded-[2px]" style={{ background: p.pattern ? `repeating-linear-gradient(135deg, ${p.color} 0 2px, transparent 2px 4px)` : p.color, boxShadow: `inset 0 0 0 1px ${p.color}` }} />
            <span className="min-w-0 flex-1 truncate">{p.label}</span>
            <span className="lp-mono lp-tab text-[var(--lp-ink)]">{p.value}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export interface Col { key: string; label: string; value: number; detail: string; axis?: string }
/**
 * Vertical columns on one zero-based axis. Hover or focus a column to read it in the line above; every column also
 * carries its full reading as an accessible name, so nothing depends on the pointer.
 */
export function Columns({ cols, unit, height = 132, name, values = true }: { cols: Col[]; unit: string; height?: number; name: string; values?: boolean }) {
  const [active, setActive] = useState<number | null>(null);
  const id = useId();
  const max = Math.max(1, ...cols.map((c) => c.value));
  const every = Math.ceil(cols.length / 8);
  const a = active === null ? null : cols[active];
  return (
    <div>
      <p id={id} aria-live="polite" className="mb-2 h-[18px] truncate text-[13px] text-[var(--lp-ink-2)]">
        {a ? <><span className="font-medium text-[var(--lp-ink)]">{a.detail}</span></> : <span className="text-[var(--lp-muted)]">Hover or focus a column to read it.</span>}
      </p>
      <ul aria-label={name} className="relative flex items-end gap-[3px] border-b border-[var(--lp-line-strong)]" style={{ height, paddingTop: 16 }} onMouseLeave={() => setActive(null)}>
        {cols.map((c, i) => (
          <li key={c.key} tabIndex={0} aria-label={`${c.detail} ${unit}`} onMouseEnter={() => setActive(i)} onFocus={() => setActive(i)} onBlur={() => setActive(null)}
            className="lp-focus group relative flex h-full min-w-0 flex-1 flex-col justify-end rounded-t-[2px] outline-offset-0">
            {values && cols.length <= 14 && c.value > 0 && <span aria-hidden className="lp-mono lp-tab absolute inset-x-0 text-center text-[11px] text-[var(--lp-ink-2)]" style={{ bottom: `calc(${Math.max((c.value / max) * 100, 3)}% + 2px)` }}>{Number.isInteger(c.value) ? c.value : c.value.toFixed(1)}</span>}
            <span className={`block w-full rounded-t-[3px] transition-colors ${active === i ? "bg-[#173d2f]" : "bg-[var(--lp-green)]"}`} style={{ height: c.value === 0 ? 2 : `${Math.max((c.value / max) * 100, 3)}%`, opacity: c.value === 0 ? 0.25 : 1 }} />
          </li>
        ))}
      </ul>
      <div aria-hidden className="mt-1.5 flex gap-[3px] text-[11px] text-[var(--lp-muted)]">
        {cols.map((c, i) => <span key={c.key} className="flex min-w-0 flex-1 justify-center whitespace-nowrap">{i % every === 0 ? c.axis ?? c.label : ""}</span>)}
      </div>
    </div>
  );
}
