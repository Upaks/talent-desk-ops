import { Copy, Eye, MoreHorizontal, Pencil, Trash2 } from "lucide-react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import type { Job } from "@/types";
import { useCopy, useJobPermissions } from "./jobs-ui";

// let the menu finish closing before a window opens, so focus and pointer events are restored cleanly
const defer = (fn: () => void) => { setTimeout(fn, 0); };
const item = "gap-2.5 rounded-[3px] px-2.5 py-2 text-[14px] text-[var(--lp-ink)] focus:bg-[rgba(22,20,15,0.06)] focus:text-[var(--lp-ink)]";

/** The three-dot menu on a job: view, edit, copy the application link, delete. */
export default function JobActionsMenu({ job, onView, onEdit, onDelete, align = "end" }: {
  job: Job; onView?: () => void; onEdit: () => void; onDelete: () => void; align?: "end" | "start";
}) {
  const { canEdit, canDelete, deleteBlocked } = useJobPermissions(job);
  const { copy } = useCopy();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          aria-label={`Actions for ${job.title}`}
          onClick={(e) => e.stopPropagation()}
          className="lp-focus inline-flex h-9 w-9 items-center justify-center rounded-[3px] text-[var(--lp-muted)] transition-colors hover:bg-[rgba(22,20,15,0.07)] hover:text-[var(--lp-ink)] data-[state=open]:bg-[rgba(22,20,15,0.07)] data-[state=open]:text-[var(--lp-ink)]"
        >
          <MoreHorizontal aria-hidden className="h-5 w-5" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align={align} onClick={(e) => e.stopPropagation()} className="lp-root w-56 rounded-[4px] border-[var(--lp-line-strong)] bg-[var(--lp-card)] p-1 shadow-[0_12px_32px_rgba(22,20,15,0.18)]">
        {onView && <DropdownMenuItem className={item} onSelect={() => defer(onView)}><Eye aria-hidden className="h-4 w-4 text-[var(--lp-muted)]" />View details</DropdownMenuItem>}
        {canEdit && <DropdownMenuItem className={item} onSelect={() => defer(onEdit)}><Pencil aria-hidden className="h-4 w-4 text-[var(--lp-muted)]" />Edit job</DropdownMenuItem>}
        {job.status === "active" && (
          <DropdownMenuItem className={item} onSelect={() => void copy(`${window.location.origin}/apply/${job.id}`)}>
            <Copy aria-hidden className="h-4 w-4 text-[var(--lp-muted)]" />Copy application link
          </DropdownMenuItem>
        )}
        {canEdit && <DropdownMenuSeparator className="bg-[var(--lp-line)]" />}
        {canEdit && (
          <DropdownMenuItem
            disabled={!canDelete}
            onSelect={() => defer(onDelete)}
            className={`${item} ${canDelete ? "!text-[var(--lp-signal)] focus:!bg-[rgba(200,68,43,0.08)]" : ""} flex-col items-start gap-0.5`}
          >
            <span className="flex items-center gap-2.5"><Trash2 aria-hidden className="h-4 w-4" />Delete job</span>
            {!canDelete && deleteBlocked && <span className="pl-[26px] text-[12px] leading-snug text-[var(--lp-muted)]">{deleteBlocked}</span>}
          </DropdownMenuItem>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
