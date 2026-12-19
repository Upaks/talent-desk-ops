import { useQuery } from "@tanstack/react-query";
import { isToday, isTomorrow } from "date-fns";
import { useAuth } from "@/hooks/use-auth";
import { canDecideCandidates } from "@/lib/candidate-status";
import type { Interview } from "@/types";

export interface QueuePage { items: { id: string; name: string; jobTitle?: string | null }[]; total: number }

/** People waiting on this user: new applicants, and (for decision makers) finished interviews awaiting a decision. */
export function useQueue() {
  const { user } = useAuth();
  const decide = canDecideCandidates(user?.role);
  const screening = useQuery<QueuePage>({ queryKey: ["/api/candidates?status=application_submitted&limit=3"], staleTime: 30_000 });
  const done1 = useQuery<QueuePage>({ queryKey: ["/api/candidates?status=interview_1_completed&limit=3"], staleTime: 30_000, enabled: decide });
  const done2 = useQuery<QueuePage>({ queryKey: ["/api/candidates?status=interview_2_completed&limit=3"], staleTime: 30_000, enabled: decide });
  const review: QueuePage = {
    total: (done1.data?.total ?? 0) + (done2.data?.total ?? 0),
    items: [...(done2.data?.items ?? []), ...(done1.data?.items ?? [])],
  };
  return {
    decide,
    screening: screening.data,
    review,
    loading: screening.isLoading || (decide && (done1.isLoading || done2.isLoading)),
    failed: screening.isError || (decide && (done1.isError || done2.isError)),
    retry: () => { void screening.refetch(); if (decide) { void done1.refetch(); void done2.refetch(); } },
  };
}

/** Interviews still to come today, and how many are tomorrow. */
export function useToday() {
  const day = new Date(); day.setHours(0, 0, 0, 0);
  const end = new Date(day); end.setDate(end.getDate() + 2);
  const q = useQuery<Interview[]>({
    queryKey: [`/api/interviews?status=scheduled&from=${encodeURIComponent(day.toISOString())}&to=${encodeURIComponent(end.toISOString())}&limit=200`],
    staleTime: 30_000,
  });
  const upcoming = (q.data ?? [])
    .filter((i) => i.status === "scheduled" && i.scheduledAt && new Date(i.scheduledAt).getTime() > Date.now() - 3600_000)
    .sort((a, b) => new Date(a.scheduledAt!).getTime() - new Date(b.scheduledAt!).getTime());
  return {
    today: upcoming.filter((i) => isToday(new Date(i.scheduledAt!))),
    tomorrow: upcoming.filter((i) => isTomorrow(new Date(i.scheduledAt!))).length,
    loading: q.isLoading,
    failed: q.isError,
    retry: () => { void q.refetch(); },
  };
}
