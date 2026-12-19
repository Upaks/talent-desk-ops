import type { ReactNode } from "react";

/** An open section on the paper: a firm rule, a serif title, and whatever belongs under it. */
export function Section({ title, aside, children, id }: { title: string; aside?: ReactNode; children: ReactNode; id: string }) {
  return (
    <section aria-labelledby={id} className="border-t border-[var(--lp-ink)] pt-3">
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-2">
        <h2 id={id} className="lp-serif text-[24px] leading-none text-[var(--lp-ink)]">{title}</h2>
        {aside}
      </div>
      {children}
    </section>
  );
}

export function SectionError({ onRetry, error }: { onRetry: () => void; error?: unknown }) {
  const e = error as { status?: number; message?: string } | null | undefined;
  const detail = e ? [e.status ? `Error ${e.status}` : "", e.message ?? ""].filter(Boolean).join(": ") : "";
  return (
    <div role="alert" className="py-6 text-[14px]">
      <p className="text-[var(--lp-signal)]">This could not be loaded.</p>
      {detail && <p className="mt-0.5 break-words text-[12px] text-[var(--lp-muted)]">{detail}</p>}
      <button type="button" onClick={onRetry} className="lp-focus lp-link mt-1 font-medium text-[var(--lp-green)]">Try again</button>
    </div>
  );
}

export function SectionEmpty({ children }: { children: ReactNode }) {
  return <p className="py-6 text-[14px] leading-relaxed text-[var(--lp-muted)]">{children}</p>;
}

export function Skeleton({ rows = 3 }: { rows?: number }) {
  return (
    <div aria-hidden className="space-y-3 py-3">
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="h-5 animate-pulse rounded-[2px] bg-[rgba(22,20,15,0.08)] motion-reduce:animate-none" style={{ width: `${88 - i * 14}%` }} />
      ))}
    </div>
  );
}

/** A bordered working panel: a small bold title, an optional action on the right, then the content. */
export function Panel({ title, aside, children, id, className = "", scrollHeight }: { title: string; aside?: ReactNode; children: ReactNode; id: string; className?: string; scrollHeight?: string }) {
  return (
    <section aria-labelledby={id} className={`flex min-w-0 flex-col rounded-[4px] border border-[var(--lp-line)] bg-[var(--lp-card)] ${className}`}>
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-b border-[var(--lp-line)] px-4 py-3">
        <h2 id={id} className="text-[14px] font-semibold text-[var(--lp-ink)]">{title}</h2>
        {aside}
      </div>
      {scrollHeight ? (
        // a fixed-height window: long lists scroll inside it instead of stretching the page; keyboard users can focus it and scroll with the arrow keys
        <div tabIndex={0} role="region" aria-labelledby={id} className={`lp-focus min-h-0 flex-1 overflow-auto overscroll-contain px-4 pb-2 pt-1 ${scrollHeight}`}>{children}</div>
      ) : (
        <div className="flex-1 px-4 pb-2 pt-1">{children}</div>
      )}
    </section>
  );
}

export const panelLink = "lp-focus lp-link text-[13px] font-medium text-[var(--lp-green)]";
export const RANGE_LABEL: Record<string, string> = { "7": "last 7 days", "30": "last 30 days", "90": "last 90 days", all: "all time" };
