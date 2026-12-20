import { Bell, CalendarCheck, FileText, Megaphone, Repeat, RefreshCw, Send, ThumbsDown, ThumbsUp, UserPlus, Briefcase, CalendarClock, Users, type LucideIcon } from "lucide-react";
import { format, isToday, isYesterday, isSameYear } from "date-fns";
import type { AppNotification } from "@/lib/notifications";

/** The nine event types the database allows (see the notifications table). */
export const TYPE_ICON: Record<string, LucideIcon> = {
  interview_scheduled: CalendarCheck, interview_evaluated: FileText, interview_reassigned: Repeat,
  offer_sent: Send, offer_accepted: ThumbsUp, offer_rejected: ThumbsDown,
  new_application: UserPlus, candidate_status_changed: RefreshCw,
  job_posted: Megaphone,
};
export const iconFor = (type: string): LucideIcon => (Object.hasOwn(TYPE_ICON, type) ? TYPE_ICON[type] : Bell);

export type CategoryKey = "interviews" | "offers" | "candidates" | "jobs" | "other";
export const CATEGORIES: { key: CategoryKey; label: string; icon: LucideIcon; types: string[] }[] = [
  { key: "interviews", label: "Interviews", icon: CalendarClock, types: ["interview_scheduled", "interview_evaluated", "interview_reassigned"] },
  { key: "offers", label: "Offers", icon: Send, types: ["offer_sent", "offer_accepted", "offer_rejected"] },
  { key: "candidates", label: "Candidates", icon: Users, types: ["new_application", "candidate_status_changed"] },
  { key: "jobs", label: "Job postings", icon: Briefcase, types: ["job_posted"] },
  { key: "other", label: "Other", icon: Bell, types: [] },
];
export const categoryOf = (type: string): CategoryKey => CATEGORIES.find((c) => c.types.includes(type))?.key ?? "other";
export const isCategory = (v: string | null): v is CategoryKey => !!v && CATEGORIES.some((c) => c.key === v);

/** Outcomes that deserve a quiet colour cue: a declined offer is the one thing that is bad news. */
export const isBadNews = (type: string) => type === "offer_rejected";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const idOf = (m: unknown, key: string): string | null => {
  if (!m || typeof m !== "object") return null;
  const v = (m as Record<string, unknown>)[key];
  return typeof v === "string" && UUID.test(v) ? v : null;
};

/** In-app paths only. */
const safePath = (l: string | null): string | null => (l && /^\/[A-Za-z0-9/_\-?=&%.#]*$/.test(l) && !l.startsWith("//") ? l : null);

/**
 * Where a notification leads. The stored link wins; most notifications carry only ids in their
 * metadata, so those lead to the interview, or else the candidate (which opens its detail panel).
 */
export function destinationOf(n: Pick<AppNotification, "link" | "metadata">): { path: string; label: string } | null {
  const own = safePath(n.link);
  if (own) return { path: own, label: own.startsWith("/interviews") ? "Open interview" : own.startsWith("/candidates") ? "Open candidate" : "Open" };
  const interview = idOf(n.metadata, "interviewId");
  if (interview) return { path: `/interviews/${interview}`, label: "Open interview" };
  const candidate = idOf(n.metadata, "candidateId");
  if (candidate) return { path: `/candidates?open=${candidate}`, label: "Open candidate" };
  if (idOf(n.metadata, "jobId")) return { path: "/jobs", label: "Open job postings" };
  return null;
}

const parse = (iso: string) => { const d = new Date(iso); return isNaN(d.getTime()) ? null : d; };
export const timeOf = (iso: string) => { const d = parse(iso); return d ? format(d, "h:mm a") : ""; };
export const fullDate = (iso: string) => { const d = parse(iso); return d ? format(d, "EEEE d MMMM yyyy, h:mm a") : ""; };
export function dayHeading(iso: string): { key: string; label: string } {
  const d = parse(iso);
  if (!d) return { key: "unknown", label: "Earlier" };
  const key = format(d, "yyyy-MM-dd");
  if (isToday(d)) return { key, label: "Today" };
  if (isYesterday(d)) return { key, label: "Yesterday" };
  return { key, label: format(d, isSameYear(d, new Date()) ? "EEEE d MMMM" : "d MMMM yyyy") };
}
