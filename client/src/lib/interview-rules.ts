import { addDays, endOfDay, format, isSameDay, startOfDay, subDays } from "date-fns";
import type { Interview } from "@/types";

/** How long after the planned start an interview can sit "scheduled" before it counts as needing to be closed out. */
export const GRACE_MS = 60 * 60 * 1000;

export type View = "upcoming" | "closeout" | "completed" | "cancelled" | "all";
export type DateRange = "any" | "today" | "week" | "past30";

export const isOpen = (i: Interview) => i.status === "pending" || i.status === "scheduled";
const at = (i: Interview) => (i.scheduledAt ? new Date(i.scheduledAt).getTime() : null);

/** Planned time has passed but nobody has closed the interview or submitted feedback. */
export const needsCloseout = (i: Interview, now = Date.now()) => i.status === "scheduled" && at(i) !== null && at(i)! < now - GRACE_MS;

export const inView = (i: Interview, v: View, now = Date.now()) => {
  switch (v) {
    case "upcoming": return isOpen(i) && !needsCloseout(i, now);
    case "closeout": return needsCloseout(i, now);
    case "completed": return i.status === "completed";
    case "cancelled": return i.status === "cancelled" || i.status === "no_show";
    default: return true;
  }
};

export const inRange = (i: Interview, r: DateRange, now = new Date()) => {
  if (r === "any") return true;
  const t = at(i);
  if (t === null) return false;
  if (r === "today") return t >= startOfDay(now).getTime() && t <= endOfDay(now).getTime();
  if (r === "week") return t >= startOfDay(now).getTime() && t <= endOfDay(addDays(now, 7)).getTime();
  return t >= startOfDay(subDays(now, 30)).getTime() && t <= endOfDay(now).getTime();
};

/** Upcoming reads soonest first with the undated at the end; everything else reads newest first. */
export const sortFor = (list: Interview[], v: View) => {
  const when = (i: Interview) => at(i);
  const asc = v === "upcoming" || v === "closeout";
  return [...list].sort((a, b) => {
    const x = when(a), y = when(b);
    if (x === null && y === null) return +new Date(b.createdAt) - +new Date(a.createdAt);
    if (x === null) return asc ? 1 : -1;
    if (y === null) return asc ? -1 : 1;
    return asc ? x - y : y - x;
  });
};

/** Heading a row sits under. */
export function groupLabel(i: Interview, v: View, now = new Date()): string {
  if (!i.scheduledAt) return "Waiting for a time";
  const d = new Date(i.scheduledAt);
  if (v === "upcoming" || v === "closeout") {
    if (v === "closeout") return "Past their planned time";
    if (isSameDay(d, now)) return "Today";
    if (isSameDay(d, addDays(now, 1))) return "Tomorrow";
    return format(d, "EEEE d MMMM");
  }
  return format(d, "MMMM yyyy");
}

export const TYPE_LABEL: Record<string, string> = { phone: "Phone", video: "Video", onsite: "On site" };
export const STATUS_LABEL: Record<string, string> = { scheduled: "Scheduled", pending: "Waiting for a time", completed: "Completed", cancelled: "Cancelled", no_show: "No show" };

/** Same rule the server enforces: the assigned interviewer, or a director and above, evaluates. */
export const canEvaluate = (i: Interview, user?: { id?: string; role?: string } | null, decide?: boolean) => !!i && (i.interviewerId === user?.id || !!decide);
