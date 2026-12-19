import { ChevronRight } from "lucide-react";
import type { Def } from "./catalog";
import { stateOf, type Integration } from "./use-integrations";
import { StatePill } from "./integration-sheet";

/** One integration: the whole row opens its panel. The label on the right says what the panel will let you do. */
export default function IntegrationRow({ def, i, onOpen }: { def: Def; i?: Integration; onOpen: () => void }) {
  const s = stateOf(i);
  const action = def.how === "tool" ? "Import" : s === "none" ? "Connect" : s === "error" ? "Fix" : "Manage";
  return (
    <li className="border-b border-[var(--lp-line)] last:border-b-0">
      <button type="button" onClick={onOpen} className="lp-focus group grid w-full grid-cols-[2.5rem_1fr_auto] items-center gap-x-4 px-4 py-3.5 text-left transition-colors hover:bg-[var(--lp-paper)]">
        <span aria-hidden className="grid h-10 w-10 place-items-center rounded-[4px] border border-[var(--lp-line)] bg-[var(--lp-paper)] text-[var(--lp-green)]"><def.icon className="h-5 w-5" /></span>
        <span className="min-w-0">
          <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span className="text-[15px] font-medium text-[var(--lp-ink)]">{def.name}</span>
            {def.how !== "tool" && <StatePill i={i} none={false} />}
          </span>
          <span className="mt-0.5 line-clamp-2 block break-words text-[13px] leading-snug text-[var(--lp-muted)]">{s === "error" && i?.lastError ? i.lastError : def.blurb}</span>
          <span className="mt-1 block text-[12px] text-[var(--lp-muted)]">{def.scope === "person" ? "Connected by each person" : "Whole workspace"}</span>
        </span>
        <span className="flex items-center gap-1 text-[13px] font-medium text-[var(--lp-green)]">{action}<ChevronRight aria-hidden className="h-4 w-4 transition-transform group-hover:translate-x-0.5 motion-reduce:transition-none" /></span>
      </button>
    </li>
  );
}
