import { useEffect, useRef, useState, type ReactNode } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { Check } from "lucide-react";
import { Eyebrow, Reveal, Window, useLandingScroll } from "./scroll";

/* ───────────── product panels (illustrative sample data) ───────────── */

const Dot = ({ state }: { state: "done" | "now" | "todo" }) => (
  <span
    aria-hidden
    className={`grid h-4 w-4 shrink-0 place-items-center rounded-full border ${
      state === "done"
        ? "border-[var(--lp-green)] bg-[var(--lp-green)] text-[var(--lp-paper)]"
        : state === "now"
          ? "border-[var(--lp-signal)] text-[var(--lp-signal)]"
          : "border-[var(--lp-line-strong)]"
    }`}
  >
    {state === "done" ? <Check className="h-2.5 w-2.5" strokeWidth={3} /> : state === "now" ? <span className="lp-live h-1.5 w-1.5 rounded-full bg-[var(--lp-signal)]" /> : null}
  </span>
);

const Field = ({ label, value }: { label: string; value: string }) => (
  <div className="border-b border-[var(--lp-line)] py-2.5">
    <div className="lp-mono text-[10px] uppercase tracking-[0.12em] text-[var(--lp-muted)]">{label}</div>
    <div className="mt-0.5 text-[14px]">{value}</div>
  </div>
);

function IntakePanel() {
  return (
    <Window title="Hiring intake" meta="REQ-0147">
      <div className="grid gap-x-8 px-5 py-2 sm:grid-cols-2">
        <Field label="Role" value="Senior Backend Engineer" />
        <Field label="Headcount" value="2 · Remote (EU)" />
        <Field label="Requested by" value="Dana Reyes, Hiring Manager" />
        <Field label="Target start" value="Q2" />
      </div>
      <div className="border-t border-[var(--lp-line)] px-5 py-4">
        <div className="lp-mono text-[10px] uppercase tracking-[0.12em] text-[var(--lp-muted)]">Job description · AI draft</div>
        <div className="mt-2 space-y-1.5" aria-hidden>
          {[92, 100, 84, 96, 60].map((w, i) => (
            <div key={i} className="h-[7px] rounded-full bg-[var(--lp-paper-2)]" style={{ width: `${w}%` }} />
          ))}
        </div>
      </div>
      <div className="border-t border-[var(--lp-line)] px-5 py-4">
        <div className="lp-mono text-[10px] uppercase tracking-[0.12em] text-[var(--lp-muted)]">Approval chain</div>
        <ol className="mt-3 space-y-2.5 text-[14px]">
          {[
            ["Hiring Manager", "Submitted", "done"],
            ["Director", "Approved", "done"],
            ["COO", "Waiting on you", "now"],
          ].map(([who, st, s]) => (
            <li key={who} className="flex items-center gap-3">
              <Dot state={s as "done" | "now"} />
              <span className="flex-1">{who}</span>
              <span className={`lp-mono text-[11px] ${s === "now" ? "text-[var(--lp-signal)]" : "text-[var(--lp-muted)]"}`}>{st}</span>
            </li>
          ))}
        </ol>
      </div>
    </Window>
  );
}

function ApplyPanel() {
  const fields = [
    ["Full name", "Short text", true],
    ["Email", "Email", true],
    ["Résumé", "File upload · PDF", true],
    ["Portfolio or GitHub", "URL", false],
    ["Authorised to work in the EU?", "Yes / No", true],
  ] as const;
  return (
    <Window title="Application form" meta="Published">
      <div className="flex items-center gap-2 border-b border-[var(--lp-line)] px-5 py-3">
        <span className="lp-mono truncate rounded-[3px] border border-[var(--lp-line-strong)] px-2 py-1 text-[11px]">hireos.app/apply/req-0147</span>
        <span className="lp-mono ml-auto text-[11px] text-[var(--lp-muted)]">42 this week</span>
      </div>
      <ul>
        {fields.map(([label, type, req], i) => (
          <li key={label} className={`flex items-center gap-3 px-5 py-3 text-[14px] ${i ? "border-t border-[var(--lp-line)]" : ""}`}>
            <span className="lp-mono w-5 text-[11px] text-[var(--lp-muted)]">{String(i + 1).padStart(2, "0")}</span>
            <span className="flex-1">
              {label}
              {req && <span className="text-[var(--lp-signal)]"> *</span>}
            </span>
            <span className="lp-mono text-[11px] text-[var(--lp-muted)]">{type}</span>
          </li>
        ))}
      </ul>
      <div className="border-t border-[var(--lp-line)] bg-[color-mix(in_srgb,var(--lp-paper-2)_60%,transparent)] px-5 py-3 text-[13px] text-[var(--lp-muted)]">
        Every submission lands in the pipeline with its résumé attached.
      </div>
    </Window>
  );
}

function ScreenPanel() {
  const rows = [
    ["Amara Okafor", 91],
    ["Priya Raman", 88],
    ["Tomas Lindqvist", 86],
    ["Lucía Fernández", 82],
    ["Jonas Weber", 79],
  ] as const;
  return (
    <Window title="Screening" meta="Sorted by assessment">
      <ul>
        {rows.map(([n, s], i) => (
          <li key={n} className={`flex items-center gap-3 px-4 py-3 sm:gap-4 sm:px-5 ${i ? "border-t border-[var(--lp-line)]" : ""}`}>
            <span className="lp-mono w-5 text-[11px] text-[var(--lp-muted)]">{i + 1}</span>
            <span className="w-28 shrink-0 truncate text-[14px] font-medium sm:w-36">{n}</span>
            <span className="relative h-[6px] flex-1 bg-[var(--lp-paper-2)]">
              <span className="absolute inset-y-0 left-0 bg-[var(--lp-green)]" style={{ width: `${s}%` }} />
            </span>
            <span className="lp-mono lp-tab w-8 text-right text-[13px]">{s}</span>
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap gap-2 border-t border-[var(--lp-line)] px-5 py-3">
        {["Shortlist", "Send assessment", "Reject with email"].map((a) => (
          <span key={a} className="lp-mono rounded-[3px] border border-[var(--lp-line-strong)] px-2 py-1 text-[11px]">
            {a}
          </span>
        ))}
      </div>
    </Window>
  );
}

function InterviewPanel() {
  const crit = [
    ["System design", 5],
    ["Code quality", 4],
    ["Communication", 5],
    ["Ownership", 4],
  ] as const;
  return (
    <Window title="Interview · Amara Okafor" meta="Panel 2 of 3">
      <div className="flex items-center justify-between border-b border-[var(--lp-line)] px-5 py-3 text-[14px]">
        <span>Thu 14:00 · Video, 60 min</span>
        <span className="lp-mono rounded-[3px] bg-[var(--lp-green-soft)] px-2 py-0.5 text-[11px] text-[var(--lp-green)]">Booked by candidate</span>
      </div>
      <div className="px-5 py-3">
        <div className="lp-mono text-[10px] uppercase tracking-[0.12em] text-[var(--lp-muted)]">Scorecard</div>
        <ul className="mt-2">
          {crit.map(([c, v], i) => (
            <li key={c} className={`flex items-center justify-between py-2.5 text-[14px] ${i ? "border-t border-[var(--lp-line)]" : ""}`}>
              {c}
              <span className="flex gap-1" aria-label={`${v} out of 5`}>
                {[1, 2, 3, 4, 5].map((n) => (
                  <span key={n} className={`h-2.5 w-5 ${n <= v ? "bg-[var(--lp-ink)]" : "bg-[var(--lp-paper-2)]"}`} />
                ))}
              </span>
            </li>
          ))}
        </ul>
      </div>
      <div className="flex items-baseline justify-between border-t border-[var(--lp-line)] px-5 py-3">
        <span className="lp-mono text-[10px] uppercase tracking-[0.12em] text-[var(--lp-muted)]">Average across panel</span>
        <span className="lp-serif lp-tab text-[28px] leading-none">4.6</span>
      </div>
    </Window>
  );
}

function OfferPanel() {
  return (
    <Window title="Final review" meta="COO · Director · CEO">
      <div className="grid grid-cols-3 border-b border-[var(--lp-line)] text-center">
        {[
          ["Assessment", "91"],
          ["Interview", "4.6"],
          ["Panel votes", "3 / 3"],
        ].map(([l, v], i) => (
          <div key={l} className={`px-3 py-4 ${i ? "border-l border-[var(--lp-line)]" : ""}`}>
            <div className="lp-mono text-[10px] uppercase tracking-[0.12em] text-[var(--lp-muted)]">{l}</div>
            <div className="lp-serif lp-tab mt-1 text-[30px] leading-none">{v}</div>
          </div>
        ))}
      </div>
      <div className="flex gap-2 px-5 py-4">
        <span className="lp-mono flex-1 rounded-[3px] bg-[var(--lp-ink)] px-3 py-2 text-center text-[12px] text-[var(--lp-paper)]">Approve &amp; send offer</span>
        <span className="lp-mono rounded-[3px] border border-[var(--lp-line-strong)] px-3 py-2 text-[12px]">Request changes</span>
      </div>
      <ol className="space-y-2.5 border-t border-[var(--lp-line)] px-5 py-4 text-[14px]">
        {[
          ["Offer emailed", "Mon 09:12", "done"],
          ["Opened by candidate", "Mon 09:40", "done"],
          ["Accepted", "Waiting", "now"],
        ].map(([t, w, s]) => (
          <li key={t} className="flex items-center gap-3">
            <Dot state={s as "done" | "now"} />
            <span className="flex-1">{t}</span>
            <span className="lp-mono text-[11px] text-[var(--lp-muted)]">{w}</span>
          </li>
        ))}
      </ol>
    </Window>
  );
}

/* ───────────── story ───────────── */

const STEPS: { id: string; n: string; title: string; body: string; points: string[]; panel: ReactNode }[] = [
  {
    id: "intake",
    n: "01",
    title: "A request becomes a requisition.",
    body: "Hiring managers submit an intake once. HireOS drafts the job description, then routes it through the approvals your company actually uses.",
    points: ["Structured hiring intake", "AI-drafted job descriptions", "Approval chain with a named owner at every step"],
    panel: <IntakePanel />,
  },
  {
    id: "apply",
    n: "02",
    title: "Applications arrive complete.",
    body: "Build the application form to fit the role. Candidates apply on a public link, and their résumé and answers are filed against the requisition.",
    points: ["Drag-and-drop form builder", "Public apply page per job", "Résumés stored and previewable in-app"],
    panel: <ApplyPanel />,
  },
  {
    id: "screen",
    n: "03",
    title: "Screening is a sorted list, not a hunt.",
    body: "Assessment scores, filters and search put the strongest candidates first. Move people forward or close them out with the right email.",
    points: ["Assessment scores beside every name", "Filter by stage, score, job", "One-click status changes with templates"],
    panel: <ScreenPanel />,
  },
  {
    id: "interview",
    n: "04",
    title: "Interviews book themselves, then get graded.",
    body: "Candidates pick a slot from a booking link. Each interviewer fills a scorecard, so decisions rest on comparable evidence.",
    points: ["Booking links for candidates", "Structured scorecards per interviewer", "Comments kept on the candidate record"],
    panel: <InterviewPanel />,
  },
  {
    id: "offer",
    n: "05",
    title: "The decision is made, and recorded.",
    body: "Leadership gets a final-review queue with every score in one place. Approve, and the offer goes out with a link the candidate can accept.",
    points: ["Final review for COO, CEO and Directors", "Offer emails with tracked acceptance", "Audit trail on every decision"],
    panel: <OfferPanel />,
  },
];

export default function StageStory() {
  const [active, setActive] = useState(0);
  const root = useLandingScroll();
  const refs = useRef<(HTMLElement | null)[]>([]);
  const reduce = useReducedMotion();

  useEffect(() => {
    const io = new IntersectionObserver(
      (entries) => {
        entries.forEach((e) => {
          if (e.isIntersecting) setActive(Number((e.target as HTMLElement).dataset.i));
        });
      },
      { root: root?.current ?? null, rootMargin: "-40% 0px -50% 0px", threshold: 0 },
    );
    refs.current.forEach((el) => el && io.observe(el));
    return () => io.disconnect();
  }, [root]);

  return (
    <section id="product" className="scroll-mt-16 border-t border-[var(--lp-line)] px-5 py-24 sm:px-8 md:py-32">
      <div className="mx-auto max-w-[1240px]">
        <Reveal>
          <Eyebrow n="01">One requisition, five stages</Eyebrow>
          <h2 className="lp-serif mt-5 max-w-[16ch] text-[clamp(2.4rem,5.4vw,4.6rem)] leading-[1.02]">
            Follow a single hire from request to signature.
          </h2>
        </Reveal>

        <div className="mt-16 grid gap-x-16 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
          <div>
            {STEPS.map((s, i) => (
              <article
                key={s.id}
                data-i={i}
                ref={(el) => {
                  refs.current[i] = el;
                }}
                className="border-t border-[var(--lp-line)] py-10 lg:min-h-[78vh] lg:py-16"
              >
                <div className="flex items-baseline gap-4">
                  <span className={`lp-mono text-[12px] transition-colors ${active === i ? "text-[var(--lp-green)]" : "text-[var(--lp-muted)]"}`}>{s.n}</span>
                  <h3 className="lp-serif text-[clamp(1.8rem,3vw,2.6rem)] leading-[1.08]">{s.title}</h3>
                </div>
                <p className="mt-5 max-w-[46ch] text-[16px] leading-[1.65] text-[var(--lp-ink-2)] sm:pl-[calc(1rem+1.6ch)]">{s.body}</p>
                <ul className="mt-6 space-y-2 sm:pl-[calc(1rem+1.6ch)]">
                  {s.points.map((p) => (
                    <li key={p} className="flex gap-3 text-[14px]">
                      <span aria-hidden className="mt-[9px] h-px w-4 shrink-0 bg-[var(--lp-ink)]" />
                      {p}
                    </li>
                  ))}
                </ul>
                {/* Small screens: the product view sits inline with its step */}
                <div className="mt-8 lg:hidden">{s.panel}</div>
              </article>
            ))}
          </div>

          <div className="relative hidden lg:block">
            <div className="sticky top-24 pt-16">
              <AnimatePresence mode="wait" initial={false}>
                <motion.div
                  key={active}
                  initial={reduce ? false : { opacity: 0, y: 14 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={reduce ? undefined : { opacity: 0, y: -8 }}
                  transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
                >
                  {STEPS[active].panel}
                </motion.div>
              </AnimatePresence>
              <div className="mt-5 flex items-center gap-1.5" aria-hidden>
                {STEPS.map((s, i) => (
                  <span key={s.id} className={`h-[3px] flex-1 transition-colors duration-300 ${i <= active ? "bg-[var(--lp-ink)]" : "bg-[var(--lp-line)]"}`} />
                ))}
              </div>
              <p className="lp-mono mt-2 text-[11px] text-[var(--lp-muted)]">Illustrative sample data</p>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
