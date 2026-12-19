import { useEffect, useState } from "react";
import { motion, useReducedMotion } from "framer-motion";
import "@/components/auth/auth.css";

const SECONDS = 6;
const STAGES = [
  { id: "intake", label: "Job intake", text: "Start from a few notes. HireOS drafts the description and requirements for you to review." },
  { id: "screening", label: "Candidate screening", text: "Every applicant lands in one list with their résumé and answers, ready to compare." },
  { id: "scheduling", label: "Interview scheduling", text: "Candidates pick a time from your real calendar. No back and forth." },
  { id: "offers", label: "Offer management", text: "Prepare the offer, get it approved, send it, and see when it is accepted." },
] as const;

const paper = "bg-[var(--lp-card)] text-[var(--lp-ink)]";
const bar = "h-[7px] rounded-[1px] bg-[rgba(22,20,15,0.12)]";

/** Runs a short scripted sequence once per mount; with reduced motion it jumps to the end. */
function useSteps(count: number, gap: number, reduce: boolean | null) {
  const [n, setN] = useState(reduce ? count : 0);
  useEffect(() => {
    if (reduce) { setN(count); return; }
    const ids = Array.from({ length: count }, (_, i) => window.setTimeout(() => setN(i + 1), (i + 1) * gap));
    return () => ids.forEach(clearTimeout);
  }, [count, gap, reduce]);
  return n;
}

function Intake({ reduce }: { reduce: boolean | null }) {
  const n = useSteps(5, 650, reduce);
  const rows: [string, string][] = [["Title", "Senior product designer"], ["Location", "Remote, Europe"], ["Type", "Full-time"]];
  return (
    <div className="space-y-4">
      <div className="flex items-baseline justify-between"><span className="lp-serif text-[22px]">New job</span><span className="lp-mono text-[11px] text-[var(--lp-muted)]">Draft</span></div>
      <div className="space-y-2.5">
        {rows.map(([k, v], i) => (
          <div key={k} className="flex items-baseline gap-4 border-b border-[var(--lp-line)] pb-2.5" style={{ opacity: n > i ? 1 : 0.18, transition: "opacity .4s" }}>
            <span className="w-16 text-[12px] text-[var(--lp-muted)]">{k}</span><span className="text-[14px]">{v}</span>
          </div>
        ))}
      </div>
      <div className="space-y-2" aria-hidden>
        {[100, 92, 64].map((w, i) => <div key={i} className={bar} style={{ width: n > 3 ? `${w}%` : "0%", transition: `width .6s ${i * 0.12}s cubic-bezier(.22,1,.36,1)` }} />)}
      </div>
      <div className="h-6">
        <span className="inline-flex items-center gap-2 rounded-[2px] bg-[var(--lp-green-soft)] px-2 py-1 text-[12px] text-[var(--lp-green)]" style={{ opacity: n > 4 ? 1 : 0, transition: "opacity .4s" }}>
          <span aria-hidden className="h-1.5 w-1.5 bg-[var(--lp-green)]" />Description drafted, ready to review
        </span>
      </div>
    </div>
  );
}

const PEOPLE = [
  { name: "Tomás Rivera", role: "Product designer", score: 71 },
  { name: "Amara Okafor", role: "Senior designer", score: 92 },
  { name: "Lena Fischer", role: "UX researcher", score: 84 },
];
function Screening({ reduce }: { reduce: boolean | null }) {
  const sorted = useSteps(1, 1400, reduce) > 0;
  const list = sorted ? [...PEOPLE].sort((a, b) => b.score - a.score) : PEOPLE;
  return (
    <div className="space-y-4">
      <div className="flex items-baseline justify-between"><span className="lp-serif text-[22px]">Applicants</span><span className="lp-mono text-[11px] text-[var(--lp-muted)]">{sorted ? "Best match first" : "As received"}</span></div>
      <ul className="space-y-2.5">
        {list.map((p) => (
          <motion.li layout={!reduce} transition={{ duration: 0.55, ease: [0.22, 1, 0.36, 1] }} key={p.name} className="flex items-center gap-3 border-b border-[var(--lp-line)] pb-2.5">
            <span aria-hidden className="grid h-8 w-8 place-items-center rounded-full bg-[var(--lp-paper-2)] text-[11px] font-medium">{p.name.split(" ").map((x) => x[0]).join("")}</span>
            <span className="min-w-0 flex-1"><span className="block truncate text-[14px]">{p.name}</span><span className="block text-[12px] text-[var(--lp-muted)]">{p.role}</span></span>
            <span className="h-[5px] w-16 bg-[rgba(22,20,15,0.1)]"><span className="block h-full bg-[var(--lp-green)]" style={{ width: `${p.score}%` }} /></span>
            <span className="lp-mono lp-tab w-7 text-right text-[12px]">{p.score}</span>
          </motion.li>
        ))}
      </ul>
    </div>
  );
}

const DAYS = [["Mon", ["10:00", "11:30", "14:00"]], ["Tue", ["10:00", "11:30", "14:00"]], ["Wed", ["10:00", "11:30", "14:00"]], ["Thu", ["10:00", "11:30", "14:00"]], ["Fri", ["10:00", "11:30", "14:00"]]] as const;
const BUSY = new Set(["Mon10:00", "Mon14:00", "Tue11:30", "Wed10:00", "Wed11:30", "Thu10:00", "Fri14:00"]);
function Scheduling({ reduce }: { reduce: boolean | null }) {
  const picked = useSteps(1, 1300, reduce) > 0;
  return (
    <div className="space-y-4">
      <div className="flex items-baseline justify-between"><span className="lp-serif text-[22px]">Choose a time</span><span className="lp-mono text-[11px] text-[var(--lp-muted)]">45 min · video</span></div>
      <div className="grid grid-cols-5 gap-2">
        {DAYS.map(([d, slots]) => (
          <div key={d} className="space-y-1.5">
            <div className="text-[12px] text-[var(--lp-muted)]">{d}</div>
            {slots.map((t) => {
              const busy = BUSY.has(d + t), on = picked && d === "Thu" && t === "14:00";
              return <div key={t} className={`lp-mono rounded-[2px] border py-1.5 text-center text-[11px] transition-colors duration-500 ${on ? "border-[var(--lp-green)] bg-[var(--lp-green)] text-[var(--lp-paper)]" : busy ? "border-transparent bg-[rgba(22,20,15,0.06)] text-[rgba(22,20,15,0.3)] line-through" : "border-[var(--lp-line-strong)]"}`}>{t}</div>;
            })}
          </div>
        ))}
      </div>
      <div className="h-6 text-[13px]" style={{ opacity: picked ? 1 : 0, transition: "opacity .5s .3s" }}>Booked for Thursday at 14:00. Invitations sent to both calendars.</div>
    </div>
  );
}

const OFFER_STATES = ["Draft", "Waiting for approval", "Sent to candidate", "Accepted"];
function Offers({ reduce }: { reduce: boolean | null }) {
  const n = useSteps(3, 1100, reduce);
  return (
    <div className="space-y-4">
      <div className="flex items-baseline justify-between"><span className="lp-serif text-[22px]">Offer letter</span><span className="lp-mono text-[11px] text-[var(--lp-muted)]">Amara Okafor</span></div>
      <div className="space-y-2" aria-hidden>{[100, 96, 100, 58].map((w, i) => <div key={i} className={bar} style={{ width: `${w}%` }} />)}</div>
      <div className="flex gap-6 text-[13px]"><div><div className="text-[12px] text-[var(--lp-muted)]">Start date</div>3 March</div><div><div className="text-[12px] text-[var(--lp-muted)]">Contract</div>Attached</div></div>
      <ol className="flex gap-1" aria-label="Offer progress">
        {OFFER_STATES.map((s, i) => <li key={s} className={`h-[3px] flex-1 transition-colors duration-500 ${i <= n ? "bg-[var(--lp-green)]" : "bg-[rgba(22,20,15,0.12)]"}`} />)}
      </ol>
      <div className="h-6"><span className={`inline-flex items-center gap-2 rounded-[2px] px-2 py-1 text-[12px] ${n === 3 ? "bg-[var(--lp-green-soft)] text-[var(--lp-green)]" : "bg-[var(--lp-paper-2)] text-[var(--lp-ink-2)]"}`}>{OFFER_STATES[n]}</span></div>
    </div>
  );
}

const VIEWS = [Intake, Screening, Scheduling, Offers];

/** The pipeline, one stage at a time. Moves on by itself; stops while the pointer or focus is on it, and never moves with reduced motion. */
export function PipelinePanel() {
  const wide = useWide();
  return wide ? <PanelBody /> : null;
}

function useWide() {
  const [wide, setWide] = useState(() => typeof window !== "undefined" && window.matchMedia("(min-width: 1024px)").matches);
  useEffect(() => {
    const m = window.matchMedia("(min-width: 1024px)");
    const on = () => setWide(m.matches);
    m.addEventListener("change", on);
    return () => m.removeEventListener("change", on);
  }, []);
  return wide;
}

function PanelBody() {
  const reduce = useReducedMotion();
  const [i, setI] = useState(0);
  const [hover, setHover] = useState(false);
  const [focused, setFocused] = useState(false);
  const auto = !reduce && !hover && !focused;
  useEffect(() => {
    if (!auto) return;
    const t = window.setTimeout(() => setI((n) => (n + 1) % STAGES.length), SECONDS * 1000);
    return () => clearTimeout(t);
  }, [i, auto]);
  const View = VIEWS[i];

  return (
    <aside className="hidden h-[100dvh] flex-1 overflow-y-auto bg-[var(--lp-green)] px-12 py-8 text-[var(--lp-paper)] lg:flex lg:flex-col xl:px-20" aria-label="What HireOS does"
      onMouseEnter={() => setHover(true)} onMouseLeave={() => setHover(false)} onFocus={() => setFocused(true)} onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setFocused(false); }}>
      <div className="flex flex-1 items-center justify-center">
        <div className="w-full max-w-[460px]">
          <div className={`rounded-[3px] p-7 shadow-[0_1px_0_rgba(0,0,0,.25)] ${paper}`} style={{ minHeight: 330 }}>
            <div key={STAGES[i].id} className="auth-card-in">
              <View reduce={reduce} />
            </div>
          </div>
          <p className="mt-3 text-[11px] text-[rgba(244,241,234,0.75)]">Sample data, for illustration.</p>
        </div>
      </div>
      <div className="mx-auto w-full max-w-[460px] pb-8">
        <div role="group" aria-label="Hiring stages" className="grid grid-cols-4 gap-3">
          {STAGES.map((s, k) => (
            <button key={s.id} type="button" aria-pressed={k === i} onClick={() => setI(k)}
              className="lp-focus group flex flex-col justify-start self-start text-left outline-offset-4 focus-visible:outline-[var(--lp-paper)]">
              <span className="relative block h-[2px] bg-[rgba(244,241,234,0.25)]" aria-hidden>
                {k < i && <span className="absolute inset-0 bg-[var(--lp-paper)]" />}
                {k === i && (auto
                  ? <motion.span key={`${i}-run`} className="absolute inset-0 origin-left bg-[var(--lp-paper)]" initial={{ scaleX: 0 }} animate={{ scaleX: 1 }} transition={{ duration: SECONDS, ease: "linear" }} />
                  : <span className="absolute inset-0 bg-[var(--lp-paper)]" />)}
              </span>
              <span className={`mt-2 block text-[13px] leading-snug transition-colors ${k === i ? "text-[var(--lp-paper)]" : "text-[rgba(244,241,234,0.75)] group-hover:text-[rgba(244,241,234,0.95)]"}`}>{s.label}</span>
            </button>
          ))}
        </div>
        <p className="mt-5 min-h-[3.2em] max-w-[44ch] text-[14px] leading-relaxed text-[rgba(244,241,234,0.85)]" aria-live="off">{STAGES[i].text}</p>
      </div>
    </aside>
  );
}
