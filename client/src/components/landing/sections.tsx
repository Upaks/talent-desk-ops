import { useState } from "react";
import { Link } from "wouter";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { ArrowRight } from "lucide-react";
import { Eyebrow, Reveal } from "./scroll";

/* ───────────── Workflows (dark) ───────────── */

type Kind = "EMAIL" | "STATUS" | "INTERVIEW" | "SLACK" | "CRM" | "WAIT" | "IF";

const RULES: { id: string; trigger: string; steps: [Kind, string][] }[] = [
  {
    id: "apply",
    trigger: "Application received",
    steps: [
      ["EMAIL", "Acknowledge the application"],
      ["IF", "Assessment score is 80 or higher"],
      ["STATUS", "Move candidate to Screened"],
      ["SLACK", "Tell #hiring a strong applicant arrived"],
    ],
  },
  {
    id: "interview",
    trigger: "Candidate moves to Interview",
    steps: [
      ["EMAIL", "Send the invitation with a booking link"],
      ["INTERVIEW", "Create the interview record"],
      ["SLACK", "Post the schedule to the hiring channel"],
      ["CRM", "Update the contact in your CRM"],
    ],
  },
  {
    id: "offer",
    trigger: "Offer accepted",
    steps: [
      ["STATUS", "Mark the candidate as hired"],
      ["CRM", "Sync the new stage to your CRM"],
      ["SLACK", "Announce the hire"],
      ["WAIT", "Wait two days"],
      ["EMAIL", "Send onboarding details"],
    ],
  },
];

export function Workflows() {
  const [rule, setRule] = useState(1);
  const reduce = useReducedMotion();
  const r = RULES[rule];
  return (
    <section id="workflows" className="lp-dark scroll-mt-16 bg-[var(--lp-ink)] px-5 py-24 text-[var(--lp-paper)] sm:px-8 md:py-32">
      <div className="mx-auto grid max-w-[1240px] gap-16 lg:grid-cols-[5fr_6fr]">
        <Reveal>
          <Eyebrow n="02" dark>Automation</Eyebrow>
          <h2 className="lp-serif mt-5 text-[clamp(2.4rem,5vw,4.2rem)] leading-[1.02]">Rules, not reminders.</h2>
          <p className="mt-6 max-w-[44ch] text-[16px] leading-[1.65] text-[#c9c5b8]">
            Every handoff you currently chase by hand can be a rule. Pick a trigger, chain the actions, and HireOS runs it the same way every time, for every candidate.
          </p>
          <div role="group" aria-label="Example workflows" className="mt-10 border-t border-white/15">
            {RULES.map((x, i) => (
              <button
                key={x.id}
                type="button"
                aria-pressed={rule === i}
                onClick={() => setRule(i)}
                className={`lp-focus flex w-full items-center justify-between border-b border-white/15 py-4 text-left transition-colors ${rule === i ? "text-[var(--lp-paper)]" : "text-[#8f8b7e] hover:text-[var(--lp-paper)]"}`}
              >
                <span className="flex items-baseline gap-4">
                  <span className="lp-mono text-[11px]">When</span>
                  <span className="lp-serif text-[24px]">{x.trigger}</span>
                </span>
                <ArrowRight className={`h-4 w-4 transition-transform ${rule === i ? "translate-x-0" : "-translate-x-1 opacity-0"}`} />
              </button>
            ))}
          </div>
        </Reveal>

        <div className="relative">
          <AnimatePresence mode="wait" initial={false}>
            <motion.ol
              key={r.id}
              initial={reduce ? false : { opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={reduce ? undefined : { opacity: 0 }}
              transition={{ duration: 0.25 }}
              className="relative"
            >
              <li className="relative pb-8 pl-10">
                <span aria-hidden className="absolute left-[7px] top-3 h-full w-px bg-white/20" />
                <span aria-hidden className="absolute left-0 top-1.5 h-[15px] w-[15px] rounded-full border border-[var(--lp-paper)] bg-[var(--lp-paper)]" />
                <span className="lp-mono text-[11px] uppercase tracking-[0.12em] text-[#a9a597]">Trigger</span>
                <p className="lp-serif mt-1 text-[28px] leading-tight">{r.trigger}</p>
              </li>
              {r.steps.map(([kind, text], i) => (
                <li key={text} className="relative pb-6 pl-10">
                  {i < r.steps.length - 1 && <span aria-hidden className="absolute left-[7px] top-3 h-full w-px bg-white/20" />}
                  <span aria-hidden className="absolute left-0 top-1.5 h-[15px] w-[15px] rounded-full border border-white/40 bg-[var(--lp-ink)]" />
                  <div className="flex items-baseline gap-4 border-b border-white/10 pb-4">
                    <span className="lp-mono w-[78px] shrink-0 text-[11px] tracking-[0.1em] text-[#a9a597]">{kind}</span>
                    <span className="text-[16px]">{text}</span>
                  </div>
                </li>
              ))}
            </motion.ol>
          </AnimatePresence>
          <p className="lp-mono mt-4 pl-10 text-[11px] text-[#8f8b7e]">Example rules. Build your own in the workflow editor.</p>
        </div>
      </div>
    </section>
  );
}

/* ───────────── Integrations ───────────── */

const INTEGRATIONS: [string, string, string][] = [
  ["GoHighLevel", "CRM", "Contacts and pipeline stages stay in step with your candidates."],
  ["Airtable", "Database", "Map HireOS fields to the columns of your own base."],
  ["Google Sheets", "Reporting", "Candidate rows sync to a sheet your team already reads."],
  ["Slack", "Alerts", "New applicants, interviews and decisions post where people work."],
  ["Calendly", "Scheduling", "Candidates book from real availability. No email ping-pong."],
  ["HiPeople", "Assessments", "Send assessments automatically and read the scores in-app."],
];

export function Integrations() {
  return (
    <section id="integrations" className="scroll-mt-16 px-5 py-24 sm:px-8 md:py-32">
      <div className="mx-auto max-w-[1240px]">
        <Reveal>
          <Eyebrow n="03">Integrations</Eyebrow>
          <div className="mt-5 grid gap-6 lg:grid-cols-2 lg:items-end">
            <h2 className="lp-serif text-[clamp(2.4rem,5vw,4.2rem)] leading-[1.02]">Fits the tools you already pay for.</h2>
            <p className="max-w-[46ch] text-[16px] leading-[1.65] text-[var(--lp-ink-2)] lg:justify-self-end">
              HireOS doesn't ask your team to change where they work. It connects to it.
            </p>
          </div>
        </Reveal>
        <ul className="mt-14 border-t border-[var(--lp-ink)]">
          {INTEGRATIONS.map(([name, kind, desc], i) => (
            <li key={name}>
              <Reveal delay={i * 0.04}>
                <div className="group grid items-baseline gap-x-8 gap-y-1 border-b border-[var(--lp-line-strong)] py-6 transition-colors hover:bg-[color-mix(in_srgb,var(--lp-paper-2)_70%,transparent)] md:grid-cols-[60px_minmax(0,1.2fr)_minmax(0,0.6fr)_minmax(0,2fr)] md:px-3">
                  <span className="lp-mono text-[11px] text-[var(--lp-muted)]">{String(i + 1).padStart(2, "0")}</span>
                  <span className="lp-serif text-[clamp(1.8rem,3vw,2.5rem)] leading-none">{name}</span>
                  <span className="lp-mono text-[11px] uppercase tracking-[0.12em] text-[var(--lp-muted)]">{kind}</span>
                  <span className="text-[15px] leading-[1.55] text-[var(--lp-ink-2)]">{desc}</span>
                </div>
              </Reveal>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

/* ───────────── Roles & control ───────────── */

const ROLES = ["Hiring Mgr", "Project Mgr", "Director", "COO", "CEO", "Admin"] as const;
// Mirrors the route permissions in the app.
const ACCESS: [string, boolean[]][] = [
  ["Dashboard, jobs, interviews", [true, true, true, true, true, true]],
  ["Candidates and form builder", [true, true, true, true, true, true]],
  ["Analytics", [false, true, true, true, true, true]],
  ["Final review and offers", [false, false, true, true, true, true]],
  ["Settings and CRM sync", [false, false, true, true, true, true]],
  ["System telemetry", [false, false, false, false, false, true]],
];

export function Control() {
  return (
    <section id="control" className="scroll-mt-16 border-t border-[var(--lp-line)] px-5 py-24 sm:px-8 md:py-32">
      <div className="mx-auto grid max-w-[1240px] gap-14 lg:grid-cols-[5fr_7fr]">
        <Reveal>
          <Eyebrow n="04">Control</Eyebrow>
          <h2 className="lp-serif mt-5 text-[clamp(2.4rem,5vw,4.2rem)] leading-[1.02]">Everyone sees what their role needs.</h2>
          <p className="mt-6 max-w-[44ch] text-[16px] leading-[1.65] text-[var(--lp-ink-2)]">
            Hiring touches salary bands, candidate data and final decisions. Role-based access keeps each of those with the people accountable for them, and an activity log records who did what.
          </p>
        </Reveal>
        <Reveal delay={0.08}>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[520px] border-collapse text-[14px]">
              <thead>
                <tr>
                  <th className="border-b border-[var(--lp-ink)] pb-3 text-left" />
                  {ROLES.map((r) => (
                    <th key={r} className="lp-mono border-b border-[var(--lp-ink)] px-1 pb-3 text-center text-[10px] font-normal uppercase tracking-[0.08em] text-[var(--lp-muted)]">
                      {r}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {ACCESS.map(([area, flags]) => (
                  <tr key={area} className="border-b border-[var(--lp-line)]">
                    <th scope="row" className="py-4 pr-4 text-left font-normal">{area}</th>
                    {flags.map((f, i) => (
                      <td key={i} className="py-4 text-center">
                        <span
                          aria-label={f ? "Has access" : "No access"}
                          className={`inline-block h-2.5 w-2.5 rounded-full ${f ? "bg-[var(--lp-green)]" : "border border-[var(--lp-line-strong)]"}`}
                        />
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Reveal>
      </div>
    </section>
  );
}

/* ───────────── Closing CTA ───────────── */

export function Closing() {
  return (
    <section className="lp-dark bg-[var(--lp-ink)] px-5 py-28 text-[var(--lp-paper)] sm:px-8 md:py-40">
      <Reveal className="mx-auto max-w-[1240px]">
        <h2 className="lp-serif max-w-[14ch] text-[clamp(3rem,8.5vw,8rem)] leading-[0.95]">Run your next hire on HireOS.</h2>
        <div className="mt-12 flex flex-wrap items-center gap-x-8 gap-y-4">
          <Link
            href="/auth"
            className="lp-focus group inline-flex items-center gap-3 bg-[var(--lp-paper)] px-7 py-4 text-[15px] font-medium text-[var(--lp-ink)] transition-colors hover:bg-white"
          >
            Get started
            <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
          </Link>
          <Link href="/auth" className="lp-focus lp-link text-[15px] text-[#c9c5b8] hover:text-[var(--lp-paper)]">
            Already have an account? Log in
          </Link>
        </div>
      </Reveal>
    </section>
  );
}
