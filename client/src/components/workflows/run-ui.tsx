import { AlertCircle, CheckCircle2, CircleSlash, Hourglass, Loader2, MinusCircle, type LucideIcon } from "lucide-react";
import { RUN_LABEL, STEP_META, type RunState, type Step } from "./workflow-model";

const TONE: Record<RunState, { cls: string; icon: LucideIcon }> = {
  completed: { cls: "bg-[var(--lp-green-soft)] text-[var(--lp-green)]", icon: CheckCircle2 },
  failed: { cls: "bg-[rgba(200,68,43,0.12)] text-[var(--lp-signal)]", icon: AlertCircle },
  running: { cls: "bg-[rgba(22,20,15,0.07)] text-[var(--lp-ink)]", icon: Loader2 },
  waiting: { cls: "bg-[rgba(183,121,31,0.15)] text-[#8a5a12]", icon: Hourglass },
  cancelled: { cls: "bg-[rgba(22,20,15,0.06)] text-[var(--lp-muted)]", icon: CircleSlash },
  other: { cls: "bg-[rgba(22,20,15,0.06)] text-[var(--lp-muted)]", icon: MinusCircle },
};

/** Always an icon and a word, never colour alone. */
export function RunPill({ state }: { state: RunState }) {
  const t = TONE[state]; const Icon = t.icon;
  return <span className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-[3px] px-2 py-0.5 text-[12px] font-medium ${t.cls}`}><Icon aria-hidden className={`h-3.5 w-3.5 ${state === "running" ? "animate-spin motion-reduce:animate-none" : ""}`} />{RUN_LABEL[state]}</span>;
}

/** A row of small icons, one per step, so a workflow can be read at a glance. */
export function StepChain({ steps, max = 8 }: { steps: Step[]; max?: number }) {
  const shown = steps.slice(0, max);
  return (
    <ol aria-label={`${steps.length} step${steps.length === 1 ? "" : "s"}`} className="flex items-center">
      {shown.map((s, i) => {
        const Icon = STEP_META[s.type]?.icon;
        return (
          <li key={i} className="flex items-center">
            {i > 0 && <span aria-hidden className="h-px w-2 bg-[var(--lp-line-strong)]" />}
            <span title={STEP_META[s.type]?.title} className="grid h-6 w-6 place-items-center rounded-[3px] border border-[var(--lp-line)] bg-[var(--lp-paper)] text-[var(--lp-ink-2)]">{Icon && <Icon aria-hidden className="h-3.5 w-3.5" />}<span className="sr-only">{STEP_META[s.type]?.title}</span></span>
          </li>
        );
      })}
      {steps.length > max && <li className="ml-1.5 text-[12px] text-[var(--lp-muted)]">+{steps.length - max}</li>}
    </ol>
  );
}
