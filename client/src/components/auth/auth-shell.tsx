import type { ReactNode } from "react";
import { Link } from "wouter";
import "@fontsource/geist-sans/400.css";
import "@fontsource/geist-sans/500.css";
import "@fontsource/geist-sans/600.css";
import "@fontsource/geist-mono/400.css";
import "@fontsource/geist-mono/500.css";
import "@fontsource/instrument-serif/400.css";
import "@fontsource/instrument-serif/400-italic.css";
import "@/components/landing/landing.css";
import { PipelinePanel } from "@/components/auth/pipeline-panel";

/** Same square-and-serif mark as the landing page. */
export function Wordmark() {
  return (
    <Link href="/" className="lp-focus inline-flex items-baseline gap-2" aria-label="HireOS home">
      <span aria-hidden className="relative top-[1px] inline-block h-[13px] w-[13px] bg-[var(--lp-green)]" />
      <span className="lp-serif text-[26px] leading-none">HireOS</span>
    </Link>
  );
}

/** Shared look for fields, buttons, notes and errors on every sign-in screen. */
export const authUi = {
  label: "mb-1.5 block text-[13px] font-medium text-[var(--lp-ink-2)]",
  input: "h-11 w-full rounded-[3px] border border-[var(--lp-line-strong)] bg-[var(--lp-card)] px-3 text-[15px] md:text-[15px] text-[var(--lp-ink)] shadow-none placeholder:text-[rgba(107,102,91,0.7)] focus-visible:border-[var(--lp-green)] focus-visible:ring-2 focus-visible:ring-[rgba(30,77,59,0.25)] focus-visible:ring-offset-0",
  button: "h-11 w-full rounded-[3px] border-0 bg-[var(--lp-green)] text-[15px] font-medium text-[var(--lp-paper)] shadow-none transition-colors hover:bg-[#173d2f] focus-visible:ring-2 focus-visible:ring-[var(--lp-green)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--lp-paper)] disabled:bg-[rgba(30,77,59,0.45)] disabled:opacity-100",
  note: "text-[13px] leading-relaxed text-[var(--lp-muted)]",
  error: "text-[13px] leading-snug text-[var(--lp-signal)]",
  link: "lp-focus lp-link font-medium text-[var(--lp-green)]",
};

export function AuthHeading({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="mb-8">
      <h1 className="lp-serif text-[42px] leading-[1.05] text-[var(--lp-ink)]">{title}</h1>
      {children && <p className="mt-3 max-w-[36ch] text-[15px] leading-relaxed text-[var(--lp-muted)] [text-wrap:balance]">{children}</p>}
    </div>
  );
}

/** Page frame. With `showcase` the right half shows the pipeline panel (large screens only). */
export function AuthShell({ children, showcase = false }: { children: ReactNode; showcase?: boolean }) {
  return (
    <div className={`lp-root h-[100dvh] overflow-y-auto overflow-x-hidden ${showcase ? "lg:flex lg:overflow-y-hidden" : ""}`}>
      <div className={`flex min-h-[100dvh] flex-col px-6 py-8 sm:px-12 ${showcase ? "lg:h-[100dvh] lg:w-[46%] lg:overflow-y-auto lg:px-16 xl:px-24" : "w-full items-center"}`}>
        <div className={showcase ? "" : "w-full max-w-[400px]"}><Wordmark /></div>
        <main className={`flex w-full flex-1 flex-col justify-center py-12 ${showcase ? "max-w-[380px]" : "max-w-[400px]"}`}>{children}</main>
      </div>
      {showcase && <PipelinePanel />}
    </div>
  );
}
