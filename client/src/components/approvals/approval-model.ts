import { formatDistanceToNow } from "date-fns";
import type { Candidate, Evaluation, EvaluationRating, Interview, Offer } from "@/types";
import { CRITERIA } from "@/components/interview/evaluation-form";

export type Tab = "all" | "awaiting" | "offers" | "accepted" | "talent_pool" | "rejected";

/** The review stage holds exactly these statuses (shared/app-constants.ts REVIEW_STATUSES). */
export const TABS: { key: Tab; label: string; hint: string; statuses: string[] }[] = [
  { key: "all", label: "Everyone", hint: "Every candidate in final review", statuses: [] },
  { key: "awaiting", label: "Awaiting decision", hint: "Interviews are done and nobody has decided yet", statuses: ["interview_1_completed", "interview_2_completed"] },
  { key: "offers", label: "Offers out", hint: "An offer has been sent and is waiting for an answer", statuses: ["offer_sent"] },
  { key: "accepted", label: "Accepted", hint: "The candidate accepted the offer", statuses: ["offer_accepted"] },
  { key: "talent_pool", label: "Talent pool", hint: "Kept for later", statuses: ["talent_pool"] },
  { key: "rejected", label: "Rejected", hint: "Not moving forward", statuses: ["rejected"] },
];
export const inTab = (c: Pick<Candidate, "status">, t: Tab) => t === "all" || TABS.find((x) => x.key === t)!.statuses.includes(c.status);
export const isAwaiting = (c: Pick<Candidate, "status">) => inTab(c, "awaiting");

export const ago = (iso?: string | null) => { if (!iso) return ""; const d = new Date(iso); return isNaN(d.getTime()) ? "" : formatDistanceToNow(d, { addSuffix: true }).replace("about ", ""); };
export const dateOf = (iso?: string | null) => { if (!iso) return ""; const d = new Date(iso); return isNaN(d.getTime()) ? "" : d.toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" }); };

export const POSITIVE: EvaluationRating[] = ["Strong Hire", "Hire"];
export const NEGATIVE: EvaluationRating[] = ["Do Not Hire", "Strong Do Not Hire"];
export const ratingTone = (r: string) => (POSITIVE.includes(r as EvaluationRating) ? "good" : NEGATIVE.includes(r as EvaluationRating) ? "bad" : "mid");

export type Reviewed = { interview: Interview; evaluations: Evaluation[] };

/** What the interviewers said, boiled down. Every number here is counted or averaged from the submitted evaluations. */
export function summarise(rows: Reviewed[]) {
  const all = rows.flatMap((r) => r.evaluations);
  const tally = new Map<string, number>();
  for (const e of all) tally.set(e.overallRating, (tally.get(e.overallRating) ?? 0) + 1);
  const criteria = CRITERIA.map((c) => {
    const s = all.map((e) => e.scores?.[c.key]?.score).filter((x): x is number => typeof x === "number" && x >= 1);
    return { key: c.key, label: c.label, n: s.length, avg: s.length ? s.reduce((a, b) => a + b, 0) / s.length : null };
  }).filter((c) => c.n > 0);
  return {
    total: all.length,
    positive: all.filter((e) => POSITIVE.includes(e.overallRating)).length,
    negative: all.filter((e) => NEGATIVE.includes(e.overallRating)).length,
    tally: Array.from(tally.entries()),
    criteria,
  };
}

export type Moment = { at: string; label: string; note?: string; tone?: "good" | "bad" | "mid" };
/** The dated things we actually know about this candidate, oldest first. */
export function momentsOf(c: Candidate, interviews: Interview[], offers: Offer[]): Moment[] {
  const m: Moment[] = [];
  if (c.createdAt) m.push({ at: c.createdAt, label: "Applied", note: c.jobTitle ?? undefined });
  for (const i of interviews) {
    if (i.status === "cancelled") continue;
    const at = i.conductedAt ?? i.scheduledAt;
    if (!at) continue;
    const kind = `${i.type.charAt(0).toUpperCase()}${i.type.slice(1)} interview`;
    m.push({ at, label: i.status === "completed" ? `${kind} held` : i.status === "no_show" ? `${kind}: no show` : new Date(at) > new Date() ? `${kind} booked` : `${kind} was scheduled`, note: i.interviewerName ? `with ${i.interviewerName}` : undefined, tone: i.status === "no_show" ? "bad" : undefined });
  }
  for (const o of offers) {
    if (o.sentAt) m.push({ at: o.sentAt, label: "Offer sent", note: o.offerType });
    if (o.respondedAt && (o.status === "accepted" || o.status === "declined")) m.push({ at: o.respondedAt, label: o.status === "accepted" ? "Offer accepted" : "Offer declined", tone: o.status === "accepted" ? "good" : "bad" });
    if (o.status === "expired" && o.expiresAt) m.push({ at: o.expiresAt, label: "Offer expired", tone: "mid" });
  }
  return m.filter((x) => !isNaN(new Date(x.at).getTime())).sort((a, b) => new Date(a.at).getTime() - new Date(b.at).getTime());
}
