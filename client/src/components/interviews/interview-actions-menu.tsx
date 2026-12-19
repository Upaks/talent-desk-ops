import { CalendarClock, CheckCircle2, ExternalLink, MoreHorizontal, UserCog, UserRound, Video, XCircle, ClipboardCheck } from "lucide-react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import type { Interview } from "@/types";
import { isOpen } from "@/lib/interview-rules";

const item = "gap-2.5 rounded-[3px] px-2.5 py-2 text-[14px] text-[var(--lp-ink)] focus:bg-[rgba(22,20,15,0.06)] focus:text-[var(--lp-ink)]";
const icon = "h-4 w-4 text-[var(--lp-muted)]";
const defer = (fn: () => void) => { setTimeout(fn, 0); };
const https = (u?: string | null) => (u && /^https:\/\//i.test(u) ? u : null);

export interface RowActions {
  canManage: boolean; canGrade: boolean;
  onDetails: (i: Interview) => void; onCandidate: (i: Interview) => void;
  onReschedule: (i: Interview) => void; onChangeInterviewer: (i: Interview) => void; onComplete: (i: Interview) => void; onCancel: (i: Interview) => void;
}

/** Everything one can do with an interview, in one place. Each entry follows the rule the page already used. */
export default function InterviewActionsMenu({ interview: i, canManage, canGrade, onDetails, onCandidate, onReschedule, onChangeInterviewer, onComplete, onCancel }: { interview: Interview } & RowActions) {
  const open = isOpen(i);
  const call = open ? https(i.videoUrl) : null;
  const name = i.candidateName ?? "the candidate";
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button type="button" aria-label={`Actions for the interview with ${name}`}
          className="lp-focus relative z-10 inline-flex h-9 w-9 items-center justify-center rounded-[3px] text-[var(--lp-muted)] transition-colors hover:bg-[rgba(22,20,15,0.07)] hover:text-[var(--lp-ink)] data-[state=open]:bg-[rgba(22,20,15,0.07)] data-[state=open]:text-[var(--lp-ink)]">
          <MoreHorizontal aria-hidden className="h-5 w-5" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="lp-root w-60 rounded-[4px] border-[var(--lp-line-strong)] bg-[var(--lp-card)] p-1 shadow-[0_12px_32px_rgba(22,20,15,0.18)]">
        <DropdownMenuItem className={item} onSelect={() => defer(() => onDetails(i))}>
          {open && canGrade ? <ClipboardCheck aria-hidden className={icon} /> : <ExternalLink aria-hidden className={icon} />}
          {i.status === "completed" ? "Open feedback" : open && canGrade ? "Open and give feedback" : "Open interview"}
        </DropdownMenuItem>
        <DropdownMenuItem className={item} onSelect={() => defer(() => onCandidate(i))}><UserRound aria-hidden className={icon} />View candidate</DropdownMenuItem>
        {call && <DropdownMenuItem className={item} onSelect={() => defer(() => window.open(call, "_blank", "noopener,noreferrer"))}><Video aria-hidden className={icon} />Join the call</DropdownMenuItem>}
        {open && canManage && (
          <>
            <DropdownMenuSeparator className="bg-[var(--lp-line)]" />
            <DropdownMenuItem className={item} onSelect={() => defer(() => onReschedule(i))}><CalendarClock aria-hidden className={icon} />Reschedule</DropdownMenuItem>
            <DropdownMenuItem className={item} onSelect={() => defer(() => onChangeInterviewer(i))}><UserCog aria-hidden className={icon} />Change interviewer</DropdownMenuItem>
            <DropdownMenuItem className={item} onSelect={() => defer(() => onComplete(i))}><CheckCircle2 aria-hidden className={icon} />Mark as completed</DropdownMenuItem>
            <DropdownMenuItem className={`${item} !text-[var(--lp-signal)] focus:!bg-[rgba(200,68,43,0.08)]`} onSelect={() => defer(() => onCancel(i))}><XCircle aria-hidden className="h-4 w-4" />Cancel interview</DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
