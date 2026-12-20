import type { ReactNode } from "react";

/** Heading for one settings section: what it is, and what it affects. */
export function SectionHead({ id, title, desc, action }: { id: string; title: string; desc?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[var(--lp-line)] pb-5">
      <div className="min-w-0">
        <h2 id={id} className="lp-serif text-[30px] leading-none">{title}</h2>
        {desc && <p className="mt-2 max-w-[62ch] text-[14px] leading-relaxed text-[var(--lp-muted)]">{desc}</p>}
      </div>
      {action}
    </div>
  );
}

/** One setting: what it is on the left, the control on the right. Rows are separated by hairlines, not boxed in cards. */
export function Row({ label, hint, htmlFor, children }: { label: string; hint?: ReactNode; htmlFor?: string; children: ReactNode }) {
  return (
    <div className="grid gap-x-10 gap-y-2 border-b border-[var(--lp-line)] py-5 md:grid-cols-[minmax(0,240px)_minmax(0,1fr)]">
      <div>
        {htmlFor ? <label htmlFor={htmlFor} className="text-[14px] font-medium text-[var(--lp-ink)]">{label}</label> : <p className="text-[14px] font-medium text-[var(--lp-ink)]">{label}</p>}
        {hint && <p className="mt-1 text-[13px] leading-relaxed text-[var(--lp-muted)]">{hint}</p>}
      </div>
      <div className="min-w-0 max-w-[520px]">{children}</div>
    </div>
  );
}

/** A small state word with a dot, used instead of coloured badges. */
export function State({ tone, children }: { tone: "on" | "off" | "warn"; children: ReactNode }) {
  const dot = tone === "on" ? "bg-[var(--lp-green)]" : tone === "warn" ? "bg-[var(--lp-amber)]" : "bg-[var(--lp-muted)]";
  return <span className="inline-flex items-center gap-2 text-[14px]"><span aria-hidden className={`h-2 w-2 rounded-full ${dot}`} />{children}</span>;
}
