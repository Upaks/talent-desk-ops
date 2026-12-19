import { Clock, MapPin, Phone, Video } from "lucide-react";
import { STATUS_LABEL, TYPE_LABEL } from "@/lib/interview-rules";
import "@/components/candidates/candidate-ui";

const DOT: Record<string, string> = {
  scheduled: "bg-[var(--lp-green)]", pending: "bg-[var(--lp-amber)]", completed: "bg-[var(--lp-ink)]",
  cancelled: "bg-[var(--lp-signal)]", no_show: "bg-[var(--lp-muted)]",
};

/** A status is a word with a dot, as everywhere else in HireOS. */
export function StatusMark({ status, overdue }: { status: string; overdue?: boolean }) {
  return (
    <span className="inline-flex items-center gap-2 text-[13px] text-[var(--lp-ink-2)]">
      <span aria-hidden className={`h-[7px] w-[7px] shrink-0 rounded-full ${overdue ? "bg-[var(--lp-signal)]" : DOT[status] ?? "bg-[var(--lp-muted)]"}`} />
      {overdue ? "Needs closing out" : STATUS_LABEL[status] ?? status}
    </span>
  );
}

const ICON = { phone: Phone, video: Video, onsite: MapPin } as const;
export function TypeMark({ type }: { type: string }) {
  const Icon = ICON[type as keyof typeof ICON] ?? Clock;
  return <span className="inline-flex items-center gap-1.5 text-[13px] text-[var(--lp-ink-2)]"><Icon aria-hidden className="h-3.5 w-3.5 text-[var(--lp-muted)]" />{TYPE_LABEL[type] ?? type}</span>;
}
