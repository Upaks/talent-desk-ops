import type { CandidateStatusValue } from "@/types";

export interface CandidateStatus { step: number; label: string; bgColor: string; textColor: string }

/** The stages a candidate moves through, in order. The values are the ones the server stores. */
export const CANDIDATE_STATUSES: Record<CandidateStatusValue, CandidateStatus> = {
  application_submitted: { step: 0, label: "Application Submitted", bgColor: "bg-green-100", textColor: "text-green-800" },
  assessment_sent: { step: 1, label: "Assessment Sent", bgColor: "bg-blue-100", textColor: "text-blue-800" },
  assessment_completed: { step: 2, label: "Assessment Completed", bgColor: "bg-teal-100", textColor: "text-teal-800" },
  interview_1_sent: { step: 3, label: "1st Interview Invited", bgColor: "bg-pink-100", textColor: "text-pink-800" },
  interview_1_scheduled: { step: 4, label: "1st Interview Scheduled", bgColor: "bg-orange-100", textColor: "text-orange-800" },
  interview_1_completed: { step: 5, label: "1st Interview Completed", bgColor: "bg-amber-100", textColor: "text-amber-800" },
  interview_2_scheduled: { step: 6, label: "2nd Interview Scheduled", bgColor: "bg-sky-100", textColor: "text-sky-800" },
  interview_2_completed: { step: 7, label: "2nd Interview Completed", bgColor: "bg-indigo-100", textColor: "text-indigo-800" },
  talent_pool: { step: 8, label: "Talent Pool", bgColor: "bg-purple-100", textColor: "text-purple-800" },
  offer_sent: { step: 9, label: "Offer Sent", bgColor: "bg-yellow-100", textColor: "text-yellow-800" },
  offer_accepted: { step: 10, label: "Offer Accepted", bgColor: "bg-emerald-100", textColor: "text-emerald-800" },
  rejected: { step: 11, label: "Rejected", bgColor: "bg-red-100", textColor: "text-red-800" },
};

export function getStatusDisplay(status: string | null | undefined): CandidateStatus {
  return CANDIDATE_STATUSES[status as CandidateStatusValue] ?? { step: 99, label: status || "Unknown", bgColor: "bg-gray-100", textColor: "text-gray-800" };
}

export const statusOptions = () => (Object.entries(CANDIDATE_STATUSES) as [CandidateStatusValue, CandidateStatus][]).map(([value, s]) => ({ value, label: s.label }));

/** Roles that may do each thing (the server enforces the same limits). */
export const canEditCandidates = (role?: string) => ["admin", "ceo", "coo", "director", "projectManager"].includes(role ?? "");
export const canDecideCandidates = (role?: string) => ["admin", "ceo", "coo", "director"].includes(role ?? "");
