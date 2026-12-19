import { useMutation, useQuery } from "@tanstack/react-query";
import { apiJson, queryClient } from "@/lib/queryClient";

export interface AppNotification { id: string; type: string; title: string; message: string; link: string | null; read: boolean; createdAt: string }
export interface NotificationList { items: AppNotification[]; unread: number }

const ICONS: Record<string, string> = {
  interview_scheduled: "📅", offer_sent: "📧", offer_accepted: "✅", offer_rejected: "❌", job_posted: "📢",
  new_application: "👤", candidate_status_changed: "🔄", interview_evaluated: "📝", interview_reassigned: "🔁",
};
export const notificationIcon = (type: string) => ICONS[type] ?? "🔔";

/** Only in-app paths are followed (a link that is not a plain path inside the app is ignored). */
export const safePath = (l: string | null): string | null => (l && /^\/[A-Za-z0-9/_\-?=&%.#]*$/.test(l) && !l.startsWith("//") ? l : null);

export const useNotifications = (limit: number, enabled = true, poll = false) =>
  useQuery<NotificationList>({ queryKey: [`/api/notifications?limit=${limit}`], enabled, staleTime: 0, refetchInterval: poll ? 30_000 : false });

const refresh = () => queryClient.invalidateQueries({ predicate: (q) => typeof q.queryKey[0] === "string" && (q.queryKey[0] as string).startsWith("/api/notifications") });
export const useMarkRead = () => useMutation({ mutationFn: (id: string) => apiJson("POST", `/api/notifications/${id}/read`, {}), onSuccess: refresh });
export const useMarkAllRead = () => useMutation({ mutationFn: () => apiJson("POST", "/api/notifications/read-all", {}), onSuccess: refresh });
