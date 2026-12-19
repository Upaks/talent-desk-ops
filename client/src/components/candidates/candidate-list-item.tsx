import { format } from "date-fns";
import type { Candidate } from "@/types";
import type { CandidateAction } from "@/lib/candidate-rules";
import { Avatar, Match, StagePill } from "./candidate-ui";
import CandidateActionsMenu from "./candidate-actions-menu";
import type { ActionCandidate } from "./action-dialogs";

export default function CandidateListItem({ candidate, onView, onAction }: { candidate: Candidate; onView: (id: string) => void; onAction: (a: CandidateAction, c: ActionCandidate) => void }) {
  return (
    <tr onClick={() => onView(candidate.id)} className="cursor-pointer border-b border-[var(--lp-line)] transition-colors last:border-b-0 hover:bg-[var(--lp-paper)]">
      <td className="min-w-0 px-5 py-3">
        <div className="flex items-center gap-3">
          <Avatar name={candidate.name} />
          <div className="min-w-0">
            <button type="button" onClick={(e) => { e.stopPropagation(); onView(candidate.id); }} className="lp-focus block max-w-full text-left">
              <span className="block truncate text-[15px] font-medium text-[var(--lp-ink)]">{candidate.name}</span>
            </button>
            <span className="block truncate text-[13px] text-[var(--lp-muted)]">{candidate.email}</span>
            <span className="mt-1 block md:hidden"><StagePill status={candidate.status} /></span>
          </div>
        </div>
      </td>
      <td className="hidden max-w-[16rem] px-3 py-3 lg:table-cell"><span className="block truncate text-[14px] text-[var(--lp-ink-2)]">{candidate.jobTitle || <span className="text-[var(--lp-muted)]">No job attached</span>}</span></td>
      <td className="hidden px-3 py-3 md:table-cell"><StagePill status={candidate.status} /></td>
      <td className="hidden px-3 py-3 xl:table-cell"><Match value={candidate.matchScore} /></td>
      <td className="hidden px-3 py-3 text-[13px] text-[var(--lp-muted)] sm:table-cell">{format(new Date(candidate.createdAt), "d MMM yyyy")}</td>
      <td className="px-3 py-2 text-right"><CandidateActionsMenu candidate={candidate} onView={() => onView(candidate.id)} onAction={onAction} /></td>
    </tr>
  );
}
