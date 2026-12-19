import { createContext, useContext, useRef, type ReactNode } from "react";
import { motion, useInView, useReducedMotion } from "framer-motion";

/** The landing page scrolls inside its own container (the app locks body scroll), so
 *  in-view observers need that container as their root. */
export const LandingScrollContext = createContext<React.RefObject<HTMLDivElement | null> | null>(null);
export const useLandingScroll = () => useContext(LandingScrollContext);

export function Reveal({
  children,
  className,
  delay = 0,
}: {
  children: ReactNode;
  className?: string;
  delay?: number;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const root = useLandingScroll();
  const reduce = useReducedMotion();
  const inView = useInView(ref, {
    once: true,
    margin: "0px 0px -8% 0px",
    ...(root ? { root: root as React.RefObject<Element> } : {}),
  });
  return (
    <motion.div
      ref={ref}
      className={className}
      initial={reduce ? false : { opacity: 0, y: 18 }}
      animate={inView || reduce ? { opacity: 1, y: 0 } : undefined}
      transition={{ duration: 0.6, delay, ease: [0.22, 1, 0.36, 1] }}
    >
      {children}
    </motion.div>
  );
}

/** Small mono label used above sections: "01 — The requisition" */
export function Eyebrow({ n, children, dark }: { n: string; children: ReactNode; dark?: boolean }) {
  return (
    <p className={`lp-mono text-[11px] uppercase tracking-[0.14em] ${dark ? "text-[#a9a597]" : "text-[var(--lp-muted)]"}`}>
      <span className={dark ? "text-[var(--lp-paper)]" : "text-[var(--lp-ink)]"}>{n}</span>
      <span className="mx-2">—</span>
      {children}
    </p>
  );
}

/** Product-window frame used for every in-page product view. */
export function Window({
  title,
  meta,
  children,
  className = "",
}: {
  title: string;
  meta?: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={`overflow-hidden rounded-[10px] border border-[var(--lp-line-strong)] bg-[var(--lp-card)] text-[var(--lp-ink)] ${className}`}>
      <div className="flex items-center justify-between border-b border-[var(--lp-line)] bg-[var(--lp-paper-2)] px-4 py-2.5">
        <span className="lp-mono text-[11px] uppercase tracking-[0.12em] text-[var(--lp-ink-2)]">{title}</span>
        {meta && <span className="lp-mono text-[11px] text-[var(--lp-muted)]">{meta}</span>}
      </div>
      {children}
    </div>
  );
}
