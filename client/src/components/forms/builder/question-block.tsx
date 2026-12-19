import { ArrowDown, ArrowUp, Copy, EyeOff, GripVertical, Trash2, TriangleAlert } from "lucide-react";
import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { TYPE_BY_ID, isLayout, type FormField } from "../form-types";
import { Question } from "../question-input";
import { SectionHeading } from "../form-preview";

interface Props {
  field: FormField; page?: number; selected: boolean; problem: string | null; when: string | null; locked: boolean;
  first: boolean; last: boolean;
  onSelect: () => void; onMove: (d: -1 | 1) => void; onDuplicate: () => void; onDelete: () => void;
}

const tool = "lp-focus flex h-8 w-8 items-center justify-center rounded-[3px] text-[var(--lp-ink-2)] transition-colors hover:bg-[rgba(22,20,15,0.08)] disabled:opacity-30 disabled:hover:bg-transparent";

/** One question on the sheet, drawn the way an applicant sees it. Click it to change it. */
export default function QuestionBlock({ field: f, page, selected, problem, when, locked, first, last, onSelect, onMove, onDuplicate, onDelete }: Props) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: f.id, disabled: locked });
  const info = TYPE_BY_ID[f.type];
  const brk = f.type === "pagebreak";
  return (
    <div ref={setNodeRef} data-qid={f.id} style={{ transform: CSS.Transform.toString(transform), transition, opacity: isDragging ? 0.55 : 1, zIndex: isDragging ? 20 : undefined }}
      className={`group relative -mx-3 rounded-[4px] px-3 transition-[background-color,box-shadow] sm:-mx-4 sm:px-4 ${selected ? "bg-[color-mix(in_srgb,var(--f-accent)_7%,transparent)] shadow-[inset_3px_0_0_var(--lp-green)]" : "hover:bg-[color-mix(in_srgb,var(--f-ink)_4%,transparent)]"} ${isDragging ? "shadow-[0_12px_28px_rgba(22,20,15,0.22)]" : ""}`}>
      {/* the whole block is one button for opening it; the tools sit beside it, not inside it */}
      <div role="button" tabIndex={0} aria-pressed={selected} aria-label={`${selected ? "Editing" : "Edit"} ${brk ? `page break before page ${page}` : `${info.label}: ${f.label || "no label yet"}`}`}
        onClick={onSelect} onKeyDown={(e) => { if (e.target === e.currentTarget && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); onSelect(); } }}
        className="lp-focus cursor-pointer rounded-[3px] py-4 pl-6 pr-1 outline-offset-[-2px]">
        {brk ? (
          <div className="flex items-center gap-3 py-1 text-[12px] font-medium text-[var(--f-muted)]">
            <span className="h-px flex-1 border-t border-dashed" style={{ borderColor: "var(--f-muted)" }} />
            Page {page} starts here
            <span className="h-px flex-1 border-t border-dashed" style={{ borderColor: "var(--f-muted)" }} />
          </div>
        ) : f.type === "section" ? (
          <SectionHeading field={f} />
        ) : (
          <div aria-hidden className="pointer-events-none">
            <Question field={{ ...f, label: f.label || "Untitled question" }} value={undefined} onChange={() => {}} disabled />
          </div>
        )}
        {(when || problem || (!isLayout(f.type) && info.type === "file")) && (
          <div className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-[12px]">
            {when && <span className="inline-flex items-center gap-1.5 text-[var(--f-muted)]"><EyeOff aria-hidden className="h-3.5 w-3.5" />{when}</span>}
            {problem && <span role="alert" className="inline-flex items-center gap-1.5 font-medium" style={{ color: "#c8442b" }}><TriangleAlert aria-hidden className="h-3.5 w-3.5" />{problem}</span>}
          </div>
        )}
      </div>

      {!locked && (
        <>
          <button type="button" {...attributes} {...listeners} aria-label={`Reorder ${f.label || "question"}. Press space, then the arrow keys, then space again.`}
            className={`lp-focus absolute left-0.5 top-3 flex h-8 w-6 cursor-grab touch-none items-center justify-center rounded-[3px] text-[var(--f-muted)] transition-opacity hover:bg-[rgba(22,20,15,0.08)] active:cursor-grabbing ${selected ? "opacity-100" : "opacity-0 focus-visible:opacity-100 group-hover:opacity-100"}`}>
            <GripVertical aria-hidden className="h-4 w-4" />
          </button>
          <div className={`absolute right-2 top-2 flex items-center rounded-[4px] border border-[var(--lp-line-strong)] bg-[var(--lp-card)] p-0.5 shadow-[0_2px_8px_rgba(22,20,15,0.12)] transition-opacity ${selected ? "opacity-100" : "pointer-events-none opacity-0 focus-within:pointer-events-auto focus-within:opacity-100 group-hover:pointer-events-auto group-hover:opacity-100"}`}>
            <button type="button" className={tool} disabled={first} onClick={() => onMove(-1)} aria-label="Move up"><ArrowUp aria-hidden className="h-4 w-4" /></button>
            <button type="button" className={tool} disabled={last} onClick={() => onMove(1)} aria-label="Move down"><ArrowDown aria-hidden className="h-4 w-4" /></button>
            {!brk && <button type="button" className={tool} onClick={onDuplicate} aria-label="Duplicate"><Copy aria-hidden className="h-4 w-4" /></button>}
            <button type="button" className={`${tool} hover:!text-[var(--lp-signal)]`} onClick={onDelete} aria-label="Delete"><Trash2 aria-hidden className="h-4 w-4" /></button>
          </div>
        </>
      )}
    </div>
  );
}
