import { useEffect, useState } from "react";
import { animate, useReducedMotion } from "framer-motion";
import { Window } from "./scroll";

type StageKey = "applied" | "screened" | "interview" | "review" | "offer";

const STAGES: { key: StageKey; label: string; count: number }[] = [
  { key: "applied", label: "Applied", count: 128 },
  { key: "screened", label: "Screened", count: 46 },
  { key: "interview", label: "Interview", count: 12 },
  { key: "review", label: "Final review", count: 3 },
  { key: "offer", label: "Offer", count: 1 },
];

const ROWS: {
  name: string;
  role: string;
  stage: StageKey;
  assess: number | null;
  interview: number | null;
  when: string;
}[] = [
  { name: "Kenji Watanabe", role: "Staff engineer", stage: "offer", assess: 93, interview: 4.8, when: "Offer sent · 2h" },
  { name: "Amara Okafor", role: "Senior engineer", stage: "review", assess: 91, interview: 4.6, when: "Awaiting COO · 1d" },
  { name: "Priya Raman", role: "Senior engineer", stage: "interview", assess: 88, interview: 4.1, when: "Panel Thu 14:00" },
  { name: "Tomas Lindqvist", role: "Senior engineer", stage: "interview", assess: 86, interview: null, when: "Booked · Fri 10:30" },
  { name: "Lucía Fernández", role: "Backend engineer", stage: "screened", assess: 82, interview: null, when: "Invite pending" },
  { name: "Jonas Weber", role: "Backend engineer", stage: "screened", assess: 79, interview: null, when: "Assessment done" },
  { name: "Hannah Cole", role: "Backend engineer", stage: "applied", assess: null, interview: null, when: "Received · 12m" },
];

const STAGE_LABEL: Record<StageKey, string> = Object.fromEntries(
  STAGES.map((s) => [s.key, s.label]),
) as Record<StageKey, string>;

function CountUp({ to }: { to: number }) {
  const reduce = useReducedMotion();
  const [v, setV] = useState(reduce ? to : 0);
  useEffect(() => {
    if (reduce) return setV(to);
    const c = animate(0, to, { duration: 1.1, ease: [0.22, 1, 0.36, 1], onUpdate: (x) => setV(Math.round(x)) });
    return () => c.stop();
  }, [to, reduce]);
  return <>{v}</>;
}

export default function HeroLedger() {
  const [pinned, setPinned] = useState<StageKey | null>(null);
  const [hover, setHover] = useState<StageKey | null>(null);
  const active = hover ?? pinned;
  const rows = active ? ROWS.filter((r) => r.stage === active) : ROWS.slice(0, 6);
  const max = STAGES[0].count;

  return (
    <Window title="REQ-0147 · Senior Backend Engineer" meta="Sample data" className="shadow-[0_1px_0_var(--lp-line),0_30px_60px_-30px_rgba(22,20,15,0.35)]">
      {/* Stage strip — hover or focus a stage to filter the ledger below */}
      <div role="group" aria-label="Filter candidates by stage. Select a stage to pin the filter." className="grid grid-cols-5 border-b border-[var(--lp-line)]">
        {STAGES.map((s, i) => {
          const on = active === s.key;
          return (
            <button
              key={s.key}
              type="button"
              aria-pressed={on}
              onClick={() => setPinned(pinned === s.key ? null : s.key)}
              onPointerEnter={(e) => e.pointerType === "mouse" && setHover(s.key)}
              onPointerLeave={() => setHover(null)}
              className={`lp-focus relative px-3 pb-3 pt-3 text-left transition-colors sm:px-4 ${i > 0 ? "border-l border-[var(--lp-line)]" : ""} ${on ? "bg-[var(--lp-green-soft)]" : "hover:bg-[color-mix(in_srgb,var(--lp-paper-2)_60%,transparent)]"}`}
            >
              <span className="lp-mono block truncate text-[9px] uppercase tracking-[0.04em] text-[var(--lp-muted)] sm:text-[11px] sm:tracking-[0.12em]">
                {s.label}
              </span>
              <span className="lp-serif lp-tab mt-1 block text-[30px] leading-none sm:text-[40px]">
                <CountUp to={s.count} />
              </span>
              <span className="mt-3 block h-[3px] w-full bg-[var(--lp-line)]">
                <span
                  className="block h-full bg-[var(--lp-green)] transition-[width] duration-700"
                  style={{ width: `${Math.max(6, (s.count / max) * 100)}%` }}
                />
              </span>
            </button>
          );
        })}
      </div>

      {/* Ledger */}
      <div className="overflow-x-auto">
        <table className="w-full min-w-[560px] border-collapse text-left text-[13px]">
          <thead>
            <tr className="lp-mono text-[10px] uppercase tracking-[0.12em] text-[var(--lp-muted)]">
              <th className="px-4 py-2.5 font-normal">Candidate</th>
              <th className="px-2 py-2.5 font-normal">Stage</th>
              <th className="px-2 py-2.5 text-right font-normal">Assess.</th>
              <th className="px-2 py-2.5 text-right font-normal">Interview</th>
              <th className="px-4 py-2.5 font-normal">Status</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.name} className="border-t border-[var(--lp-line)]">
                <td className="px-4 py-2.5">
                  <span className="block font-medium leading-tight">{r.name}</span>
                  <span className="text-[12px] text-[var(--lp-muted)]">{r.role}</span>
                </td>
                <td className="px-2 py-2.5">
                  <span
                    className={`lp-mono inline-block rounded-[3px] border px-1.5 py-0.5 text-[10px] uppercase tracking-[0.08em] ${
                      r.stage === "review"
                        ? "border-[var(--lp-signal)] text-[var(--lp-signal)]"
                        : r.stage === "offer"
                          ? "border-[var(--lp-green)] bg-[var(--lp-green)] text-[var(--lp-paper)]"
                          : "border-[var(--lp-line-strong)] text-[var(--lp-ink-2)]"
                    }`}
                  >
                    {STAGE_LABEL[r.stage]}
                  </span>
                </td>
                <td className="lp-mono lp-tab px-2 py-2.5 text-right">{r.assess ?? "—"}</td>
                <td className="lp-mono lp-tab px-2 py-2.5 text-right">{r.interview?.toFixed(1) ?? "—"}</td>
                <td className="px-4 py-2.5 text-[12px] text-[var(--lp-muted)]">{r.when}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Window>
  );
}
