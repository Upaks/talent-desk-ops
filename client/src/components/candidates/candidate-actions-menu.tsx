import { CalendarPlus, Eye, MoreHorizontal, RotateCcw, UserMinus, Archive } from "lucide-react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { useAuth } from "@/hooks/use-auth";
import { availableActions, type CandidateAction } from "@/lib/candidate-rules";
import type { ActionCandidate } from "./action-dialogs";

const item = "gap-2.5 rounded-[3px] px-2.5 py-2 text-[14px] text-[var(--lp-ink)] focus:bg-[rgba(22,20,15,0.06)] focus:text-[var(--lp-ink)]";
const icon = "h-4 w-4 text-[var(--lp-muted)]";
// let the menu finish closing before a window opens, so focus and pointer events are restored cleanly
const defer = (fn: () => void) => { setTimeout(fn, 0); };

/** The three-dot menu on a candidate: view, then whichever actions this person may take at this stage. */
export default function CandidateActionsMenu({ candidate, onView, onAction, hideView }: {
  candidate: ActionCandidate; onView: () => void; hideView?: boolean; onAction: (a: CandidateAction, c: ActionCandidate) => void;
}) {
  const { user } = useAuth();
  const can = availableActions(candidate, user?.role);
  const decisions = can["talent-pool"] || can.reject || can.reopen;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          aria-label={`Actions for ${candidate.name}`}
          onClick={(e) => e.stopPropagation()}
          className="lp-focus inline-flex h-9 w-9 items-center justify-center rounded-[3px] text-[var(--lp-muted)] transition-colors hover:bg-[rgba(22,20,15,0.07)] hover:text-[var(--lp-ink)] data-[state=open]:bg-[rgba(22,20,15,0.07)] data-[state=open]:text-[var(--lp-ink)]"
        >
          <MoreHorizontal aria-hidden className="h-5 w-5" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" onClick={(e) => e.stopPropagation()} className="lp-root w-56 rounded-[4px] border-[var(--lp-line-strong)] bg-[var(--lp-card)] p-1 shadow-[0_12px_32px_rgba(22,20,15,0.18)]">
        {!hideView && <DropdownMenuItem className={item} onSelect={() => defer(onView)}><Eye aria-hidden className={icon} />View details</DropdownMenuItem>}
        {can.interview && <DropdownMenuItem className={item} onSelect={() => defer(() => onAction("interview", candidate))}><CalendarPlus aria-hidden className={icon} />{candidate.status === "interview_1_sent" ? "Interview (invited)" : "Interview"}</DropdownMenuItem>}
        {decisions && (can.interview || !hideView) && <DropdownMenuSeparator className="bg-[var(--lp-line)]" />}
        {can["talent-pool"] && <DropdownMenuItem className={item} onSelect={() => defer(() => onAction("talent-pool", candidate))}><Archive aria-hidden className={icon} />Move to talent pool</DropdownMenuItem>}
        {can.reject && <DropdownMenuItem className={`${item} !text-[var(--lp-signal)] focus:!bg-[rgba(200,68,43,0.08)]`} onSelect={() => defer(() => onAction("reject", candidate))}><UserMinus aria-hidden className="h-4 w-4" />Reject</DropdownMenuItem>}
        {can.reopen && <DropdownMenuItem className={item} onSelect={() => defer(() => onAction("reopen", candidate))}><RotateCcw aria-hidden className={icon} />Reopen</DropdownMenuItem>}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
