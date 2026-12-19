import { format } from "date-fns";
import { MapPin } from "lucide-react";
import type { Candidate } from "@/types";
import type { CandidateAction } from "@/lib/candidate-rules";
import { Avatar, Match, StagePill } from "./candidate-ui";
import CandidateActionsMenu from "./candidate-actions-menu";
import type { ActionCandidate } from "./action-dialogs";

export default function CandidateCard({ candidate, onView, onAction }: { candidate: Candidate; onView: (id: string) => void; onAction: (a: CandidateAction, c: ActionCandidate) => void }) {
  const skills = (candidate.skills ?? []).slice(0, 4);
  const extra = (candidate.skills ?? []).length - skills.length;
  return (
    <article className="flex flex-col rounded-[4px] border border-[var(--lp-line)] bg-[var(--lp-card)] transition-colors hover:border-[var(--lp-line-strong)]">
      <div className="flex items-start gap-3 px-4 pt-4">
        <Avatar name={candidate.name} size={40} />
        <div className="min-w-0 flex-1">
          <button type="button" onClick={() => onView(candidate.id)} className="lp-focus block max-w-full text-left">
            <h3 className="truncate text-[16px] font-medium text-[var(--lp-ink)]">{candidate.name}</h3>
          </button>
          <p className="truncate text-[13px] text-[var(--lp-muted)]">{candidate.jobTitle || "No job attached"}</p>
        </div>
        <CandidateActionsMenu candidate={candidate} onView={() => onView(candidate.id)} onAction={onAction} />
      </div>
      <div className="space-y-3 px-4 pb-4 pt-3">
        <StagePill status={candidate.status} />
        <Match value={candidate.matchScore} wide />
        {skills.length > 0 && (
          <ul className="flex flex-wrap gap-1.5">
            {skills.map((s) => <li key={s} className="rounded-[3px] border border-[var(--lp-line)] px-1.5 py-0.5 text-[12px] text-[var(--lp-ink-2)]">{s}</li>)}
            {extra > 0 && <li className="px-1 py-0.5 text-[12px] text-[var(--lp-muted)]">+{extra}</li>}
          </ul>
        )}
      </div>
      <div className="mt-auto flex items-center justify-between gap-3 border-t border-[var(--lp-line)] px-4 py-2.5 text-[12px] text-[var(--lp-muted)]">
        <span className="flex min-w-0 items-center gap-1.5">{candidate.location && <><MapPin aria-hidden className="h-3.5 w-3.5 shrink-0" /><span className="truncate">{candidate.location}</span></>}</span>
        <span className="shrink-0">Applied {format(new Date(candidate.createdAt), "d MMM yyyy")}</span>
      </div>
    </article>
  );
}
