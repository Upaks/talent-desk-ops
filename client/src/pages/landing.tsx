import { useEffect, useRef, useState } from "react";
import { Link, Redirect, useLocation } from "wouter";
import { motion, useReducedMotion } from "framer-motion";
import { ArrowRight, Menu, X } from "lucide-react";
import { useAuth } from "@/hooks/use-auth";
import "@fontsource/geist-sans/400.css";
import "@fontsource/geist-sans/500.css";
import "@fontsource/geist-sans/600.css";
import "@fontsource/geist-mono/400.css";
import "@fontsource/geist-mono/500.css";
import "@fontsource/instrument-serif/400.css";
import "@fontsource/instrument-serif/400-italic.css";
import "@/components/landing/landing.css";
import { LandingScrollContext, Reveal } from "@/components/landing/scroll";
import HeroLedger from "@/components/landing/hero-ledger";
import StageStory from "@/components/landing/stage-story";
import { Closing, Control, Integrations, Workflows } from "@/components/landing/sections";

const NAV = [
  { id: "product", label: "Product" },
  { id: "workflows", label: "Automation" },
  { id: "integrations", label: "Integrations" },
  { id: "control", label: "Control" },
];

const REPLACES = ["The hiring spreadsheet", "The approval email thread", "The calendar ping-pong", "The offer PDF"];

function Wordmark({ className = "" }: { className?: string }) {
  return (
    <Link href="/" className={`lp-focus inline-flex items-baseline gap-2 ${className}`} aria-label="HireOS home">
      <span aria-hidden className="relative top-[1px] inline-block h-[13px] w-[13px] bg-[var(--lp-green)]" />
      <span className="lp-serif text-[26px] leading-none">HireOS</span>
    </Link>
  );
}

export default function LandingPage() {
  const { user, isLoading } = useAuth();
  const [location] = useLocation();
  const [navOpen, setNavOpen] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  const reduce = useReducedMotion();

  useEffect(() => {
    document.body.style.overflow = navOpen ? "hidden" : "";
    return () => {
      document.body.style.overflow = "";
    };
  }, [navOpen]);

  const go = (id: string) => {
    setNavOpen(false);
    document.getElementById(id)?.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
  };

  if (isLoading) {
    return (
      <div className="lp-root flex min-h-screen items-center justify-center">
        <span className="lp-serif text-[28px]">HireOS</span>
      </div>
    );
  }

  if (user && location === "/") {
    return <Redirect to="/dashboard" />;
  }

  return (
    <div ref={scrollRef} className="lp-root h-[100dvh] overflow-y-auto overflow-x-hidden scroll-smooth">
      <LandingScrollContext.Provider value={scrollRef}>
        {/* Nav */}
        <header className="sticky top-0 z-40 border-b border-[var(--lp-line)] bg-[color-mix(in_srgb,var(--lp-paper)_92%,transparent)] backdrop-blur-sm">
          <div className="mx-auto flex h-16 max-w-[1240px] items-center justify-between px-5 sm:px-8">
            <Wordmark />
            <nav aria-label="Primary" className="hidden items-center gap-9 md:flex">
              {NAV.map((n) => (
                <button key={n.id} type="button" onClick={() => go(n.id)} className="lp-focus lp-link text-[14px] text-[var(--lp-ink-2)] hover:text-[var(--lp-ink)]">
                  {n.label}
                </button>
              ))}
            </nav>
            <div className="hidden items-center gap-6 md:flex">
              <Link href="/auth" className="lp-focus lp-link text-[14px]">Log in</Link>
              <Link
                href="/auth"
                className="lp-focus bg-[var(--lp-ink)] px-4 py-2 text-[14px] font-medium text-[var(--lp-paper)] transition-colors hover:bg-[var(--lp-green)]"
              >
                Get started
              </Link>
            </div>
            <button
              type="button"
              onClick={() => setNavOpen((o) => !o)}
              className="lp-focus -mr-2 p-2 md:hidden"
              aria-label={navOpen ? "Close menu" : "Open menu"}
              aria-expanded={navOpen}
            >
              {navOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
          </div>
          {navOpen && (
            <div className="max-h-[calc(100dvh-4rem)] overflow-y-auto border-t border-[var(--lp-line)] bg-[var(--lp-paper)] px-5 pb-6 pt-2 md:hidden">
              {NAV.map((n) => (
                <button key={n.id} type="button" onClick={() => go(n.id)} className="lp-focus lp-serif block w-full border-b border-[var(--lp-line)] py-4 text-left text-[28px]">
                  {n.label}
                </button>
              ))}
              <div className="mt-6 flex gap-3">
                <Link href="/auth" onClick={() => setNavOpen(false)} className="lp-focus flex-1 border border-[var(--lp-ink)] py-3 text-center text-[15px]">Log in</Link>
                <Link href="/auth" onClick={() => setNavOpen(false)} className="lp-focus flex-1 bg-[var(--lp-ink)] py-3 text-center text-[15px] text-[var(--lp-paper)]">Get started</Link>
              </div>
            </div>
          )}
        </header>

        <main>
          {/* Hero */}
          <section className="px-5 pb-20 pt-14 sm:px-8 md:pb-28 md:pt-20">
            <div className="mx-auto max-w-[1240px]">
              <motion.p
                initial={reduce ? false : { opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ duration: 0.6 }}
                className="lp-mono text-[11px] uppercase tracking-[0.14em] text-[var(--lp-muted)]"
              >
                Recruitment operations platform
              </motion.p>
              <motion.h1
                initial={reduce ? false : { opacity: 0, y: 24 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.8, ease: [0.22, 1, 0.36, 1] }}
                className="lp-serif mt-6 text-[clamp(3.5rem,11.5vw,10.5rem)] leading-[0.9]"
              >
                Every hire,
                <br />
                <em className="text-[var(--lp-green)]">accounted for.</em>
              </motion.h1>

              <div className="mt-12 grid gap-10 md:mt-16 md:grid-cols-[minmax(0,6fr)_minmax(0,5fr)] md:items-end">
                <motion.p
                  initial={reduce ? false : { opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: 0.25, duration: 0.6 }}
                  className="max-w-[48ch] text-[18px] leading-[1.6] text-[var(--lp-ink-2)] md:text-[20px]"
                >
                  HireOS runs the whole requisition in one system: intake and approvals, applications, screening, interviews and the final offer. Leadership sees the same record the recruiter works from.
                </motion.p>
                <motion.div
                  initial={reduce ? false : { opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: 0.35, duration: 0.6 }}
                  className="flex flex-wrap items-center gap-x-8 gap-y-4 md:justify-end"
                >
                  <Link
                    href="/auth"
                    className="lp-focus group inline-flex items-center gap-3 bg-[var(--lp-ink)] px-7 py-4 text-[15px] font-medium text-[var(--lp-paper)] transition-colors hover:bg-[var(--lp-green)]"
                  >
                    Get started
                    <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
                  </Link>
                  <button type="button" onClick={() => go("product")} className="lp-focus lp-link text-[15px]">
                    See how a hire moves
                  </button>
                </motion.div>
              </div>

              <motion.div
                initial={reduce ? false : { opacity: 0, y: 32 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.45, duration: 0.8, ease: [0.22, 1, 0.36, 1] }}
                className="mt-16 md:mt-24"
              >
                <HeroLedger />
              </motion.div>
            </div>
          </section>

          {/* What it replaces */}
          <section aria-label="What HireOS replaces" className="border-y border-[var(--lp-ink)] bg-[var(--lp-paper-2)]">
            <div className="mx-auto grid max-w-[1240px] grid-cols-2 md:grid-cols-[auto_1fr_1fr_1fr_1fr]">
              <p className="lp-mono col-span-2 flex items-center px-5 py-4 text-[11px] uppercase tracking-[0.14em] text-[var(--lp-muted)] sm:px-8 md:col-span-1 md:pr-10">
                Replaces
              </p>
              {REPLACES.map((t) => (
                <p key={t} className="lp-serif border-t border-[var(--lp-line-strong)] px-5 py-5 text-[20px] leading-tight md:border-l md:border-t-0 md:px-6 md:text-[22px]">
                  <span className="line-through decoration-[var(--lp-signal)] decoration-2">{t}</span>
                </p>
              ))}
            </div>
          </section>

          <StageStory />
          <Workflows />
          <Integrations />
          <Control />
          <Closing />
        </main>

        <footer className="lp-dark border-t border-white/15 bg-[var(--lp-ink)] px-5 py-12 text-[var(--lp-paper)] sm:px-8">
          <div className="mx-auto flex max-w-[1240px] flex-col gap-8 md:flex-row md:items-center md:justify-between">
            <div className="flex items-baseline gap-4">
              <Wordmark />
              <span className="lp-mono text-[11px] text-[#8f8b7e]">Automated hiring platform</span>
            </div>
            <nav aria-label="Footer" className="flex flex-wrap gap-x-8 gap-y-3 text-[14px] text-[#c9c5b8]">
              {NAV.map((n) => (
                <button key={n.id} type="button" onClick={() => go(n.id)} className="lp-focus lp-link hover:text-[var(--lp-paper)]">
                  {n.label}
                </button>
              ))}
              <Link href="/auth" className="lp-focus lp-link hover:text-[var(--lp-paper)]">Log in</Link>
              <Link href="/auth" className="lp-focus lp-link text-[var(--lp-paper)]">Get started</Link>
            </nav>
          </div>
          <p className="lp-mono mx-auto mt-10 max-w-[1240px] border-t border-white/15 pt-6 text-[11px] text-[#8f8b7e]">
            © {new Date().getFullYear()} HireOS. All rights reserved.
          </p>
        </footer>
      </LandingScrollContext.Provider>
    </div>
  );
}
