import { useQueries } from "@tanstack/react-query";
import type { Evaluation, Interview } from "@/types";

export type FeedbackState = { submitted: boolean; count: number } | { error: true } | undefined;

/**
 * Who has submitted feedback, for the completed interviews currently on screen only (one small request each).
 * Evaluations are blind: until you submit yours you only see how many exist if you are a director or above, so "count" is what you may see.
 */
export function useFeedback(rows: Interview[], enabled: boolean) {
  const ids = rows.filter((i) => i.status === "completed").map((i) => i.id);
  const results = useQueries({
    queries: ids.map((id) => ({
      queryKey: [`/api/interviews/${id}/evaluations`], enabled, staleTime: 60_000,
    })),
  });
  const map = new Map<string, FeedbackState>();
  ids.forEach((id, n) => {
    const d = results[n]?.data as { submitted: boolean; items: Evaluation[] } | undefined;
    map.set(id, d ? { submitted: d.submitted, count: d.items.length } : results[n]?.isError ? { error: true } : undefined);
  });
  return map;
}
