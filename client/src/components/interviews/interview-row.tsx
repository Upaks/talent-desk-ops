import { format, formatDistanceToNowStrict } from "date-fns";
import type { Interview } from "@/types";
import { needsCloseout } from "@/lib/interview-rules";
import { Avatar } from "@/components/candidates/candidate-ui";
import { StatusMark, TypeMark } from "./interview-ui";
import InterviewActionsMenu, { type RowActions } from "./interview-actions-menu";
import type { FeedbackState } from "./use-feedback";

/** The one-line feedback signal: what is owed, or what is in. Silent where nothing can be said honestly. */
function Feedback({ interview, state, mine, decide }: { interview: Interview; state: FeedbackState; mine: boolean; decide: boolean }) {
  if (interview.status === "scheduled" && needsCloseout(interview)) {
    return mine || decide ? <span className="text-[13px] font-medium text-[var(--lp-signal)]">Feedback due</span> : <span className="text-[13px] text-[var(--lp-muted)]">Not closed out</span>;
  }
  if (interview.status !== "completed") return null;
  if (!state) return <span className="text-[13px] text-[var(--lp-muted)]">Checking feedback…</span>;
  if ("error" in state) return null;
  if (mine && !state.submitted) return <span className="text-[13px] font-medium text-[var(--lp-signal)]">Your feedback is due</span>;
  if (state.submitted || state.count > 0) return <span className="text-[13px] text-[var(--lp-green)]">{state.count > 0 ? `${state.count} feedback in` : "Your feedback is in"}</span>;
  return decide ? <span className="text-[13px] text-[var(--lp-muted)]">No feedback yet</span> : null;
}

export default function InterviewRow({ interview: i, jobTitle, feedback, mine, decide, actions, selected, onOpen }: {
  interview: Interview; jobTitle?: string | null; feedback: FeedbackState; mine: boolean; decide: boolean; actions: RowActions; selected?: boolean; onOpen: () => void;
}) {
  const when = i.scheduledAt ? new Date(i.scheduledAt) : null;
  const overdue = needsCloseout(i);
  const future = when && when.getTime() > Date.now();
  const name = i.candidateName || "Candidate";
  return (
    <li className={`group relative grid grid-cols-[1fr_auto] items-center gap-x-3 gap-y-2 border-b border-[var(--lp-line)] px-4 py-3.5 last:border-b-0 hover:bg-[rgba(22,20,15,0.025)] md:grid-cols-[104px_minmax(0,1.5fr)_minmax(0,1fr)_minmax(0,1fr)_40px] md:gap-x-5 md:px-5 ${selected ? "bg-[var(--lp-green-soft)]" : ""}`}>
      <div className="col-start-1 row-start-1 md:col-auto md:row-auto">
        {when ? (
          <>
            <p className="lp-mono lp-tab text-[15px] font-medium text-[var(--lp-ink)]">{format(when, "HH:mm")}</p>
            <p className="text-[12px] text-[var(--lp-muted)]">{format(when, when.getFullYear() === new Date().getFullYear() ? "EEE d MMM" : "d MMM yyyy")}</p>
            {future && <p className="text-[12px] text-[var(--lp-green)]">in {formatDistanceToNowStrict(when)}</p>}
          </>
        ) : <p className="text-[13px] text-[var(--lp-amber)]">No time yet</p>}
      </div>

      <div className="col-span-2 row-start-2 flex min-w-0 items-center gap-3 md:col-span-1 md:col-start-2 md:row-start-1">
        <Avatar name={name} size={34} />
        <div className="min-w-0">
          <button type="button" onClick={onOpen} className="lp-focus block max-w-full truncate text-left text-[15px] font-medium text-[var(--lp-ink)] after:absolute after:inset-0 after:content-['']">{name}</button>
          <span className="block truncate text-[13px] text-[var(--lp-muted)]">{jobTitle || "Job not shown"}</span>
        </div>
      </div>

      <div className="col-span-2 row-start-3 flex flex-wrap items-center gap-x-4 gap-y-1 md:col-span-1 md:col-start-3 md:row-start-1 md:block md:space-y-1">
        <TypeMark type={i.type} />
        <span className="block truncate text-[13px] text-[var(--lp-muted)]">{i.interviewerName ? `with ${i.interviewerName}` : "No interviewer"}</span>
      </div>

      <div className="col-span-2 row-start-4 flex flex-wrap items-center gap-x-4 gap-y-1 md:col-span-1 md:col-start-4 md:row-start-1 md:block md:space-y-1">
        <StatusMark status={i.status} overdue={overdue} />
        <span className="block"><Feedback interview={i} state={feedback} mine={mine} decide={decide} /></span>
      </div>

      <div className="col-start-2 row-start-1 flex items-center justify-end gap-1 md:col-auto md:row-auto">
        <InterviewActionsMenu interview={i} {...actions} />
      </div>
    </li>
  );
}
