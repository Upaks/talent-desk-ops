import { useState } from "react";
import { Bell, BellOff, CalendarCheck, CheckCheck, FileText, Megaphone, Repeat, RefreshCw, Send, ThumbsDown, ThumbsUp, UserPlus, type LucideIcon } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { formatDistanceToNow, isToday } from "date-fns";
import { useLocation } from "wouter";
import { useMarkAllRead, useMarkRead, useNotifications, type AppNotification } from "@/lib/notifications";
import { destinationOf } from "./notification-model";

const ICON: Record<string, LucideIcon> = {
  interview_scheduled: CalendarCheck, offer_sent: Send, offer_accepted: ThumbsUp, offer_rejected: ThumbsDown, job_posted: Megaphone,
  new_application: UserPlus, candidate_status_changed: RefreshCw, interview_evaluated: FileText, interview_reassigned: Repeat,
};

/** A bad date from the server must not take down the header. */
const ago = (iso: string) => { const d = new Date(iso); return isNaN(d.getTime()) ? "" : formatDistanceToNow(d, { addSuffix: true }).replace("about ", ""); };
const dayOf = (iso: string) => { const d = new Date(iso); return !isNaN(d.getTime()) && isToday(d); };

function Item({ n, onOpen }: { n: AppNotification; onOpen: (n: AppNotification) => void }) {
  const Icon = Object.hasOwn(ICON, n.type) ? ICON[n.type] : Bell;
  return (
    <li>
      <button type="button" onClick={() => onOpen(n)} className="lp-focus group relative grid w-full grid-cols-[2rem_1fr] gap-x-3 px-4 py-3 text-left transition-colors hover:bg-[var(--lp-paper)]">
        {!n.read && <span aria-hidden className="absolute inset-y-0 left-0 w-[3px] bg-[var(--lp-green)]" />}
        <span aria-hidden className={`grid h-8 w-8 place-items-center rounded-[4px] border ${n.read ? "border-[var(--lp-line)] text-[var(--lp-muted)]" : "border-[var(--lp-green)] bg-[var(--lp-green-soft)] text-[var(--lp-green)]"}`}><Icon className="h-4 w-4" /></span>
        <span className="min-w-0">
          <span className="flex items-start justify-between gap-3">{!n.read && <span className="sr-only">Unread: </span>}
            <span className={`line-clamp-2 text-[14px] leading-snug ${n.read ? "text-[var(--lp-ink-2)]" : "font-medium text-[var(--lp-ink)]"}`}>{n.title}</span>
            <span className="mt-0.5 shrink-0 whitespace-nowrap text-[12px] text-[var(--lp-muted)]">{ago(n.createdAt)}</span>
          </span>
          {n.message && <span className="mt-0.5 line-clamp-2 block break-words text-[13px] leading-snug text-[var(--lp-muted)]">{n.message}</span>}
        </span>
      </button>
    </li>
  );
}

export default function NotificationBell() {
  const [, setLocation] = useLocation();
  const [open, setOpen] = useState(false);
  const { data, isLoading, isError, refetch } = useNotifications(10, true, true); // the same call gives the unread count; it refreshes every 30 seconds
  const markRead = useMarkRead();
  const markAll = useMarkAllRead();
  const unread = data?.unread ?? 0;

  const openItem = (n: AppNotification) => {
    if (!n.read) markRead.mutate(n.id);
    const p = destinationOf(n)?.path;
    if (p) { setLocation(p); setOpen(false); }
  };

  const items = data?.items ?? [];
  const today = items.filter((n) => dayOf(n.createdAt));
  const earlier = items.filter((n) => !dayOf(n.createdAt));
  const groups = [{ label: "Today", list: today }, { label: "Earlier", list: earlier }].filter((g) => g.list.length);

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button type="button" aria-label={unread ? `Notifications, ${unread} unread` : "Notifications"}
          className="lp-focus relative grid h-10 w-10 place-items-center rounded-[3px] border border-[var(--lp-line-strong)] bg-[var(--lp-card)] text-[var(--lp-ink)] transition-colors hover:border-[var(--lp-ink)]">
          <Bell aria-hidden className="h-[18px] w-[18px]" />
          {unread > 0 && <span aria-hidden className="lp-tab absolute -right-1.5 -top-1.5 grid h-[18px] min-w-[18px] place-items-center rounded-full bg-[var(--lp-signal)] px-1 text-[11px] font-semibold leading-none text-white ring-2 ring-[var(--lp-paper)]">{unread > 99 ? "99+" : unread}</span>}
        </button>
      </PopoverTrigger>
      <PopoverContent align="end" sideOffset={8} className="lp-root w-[min(400px,calc(100vw-1.5rem))] overflow-hidden rounded-[6px] border border-[var(--lp-line-strong)] bg-[var(--lp-card)] p-0 text-[var(--lp-ink)] shadow-[0_18px_48px_rgba(22,20,15,0.22)]">
        <div className="flex items-center justify-between gap-3 border-b border-[var(--lp-line)] px-4 py-3">
          <div className="flex items-baseline gap-2">
            <h2 className="lp-serif text-[24px] leading-none">Notifications</h2>
            {unread > 0 && <span className="text-[13px] text-[var(--lp-muted)]">{unread} unread</span>}
          </div>
          {unread > 0 && (
            <button type="button" onClick={() => markAll.mutate()} disabled={markAll.isPending} className="lp-focus inline-flex items-center gap-1.5 rounded-[3px] px-2 py-1 text-[13px] font-medium text-[var(--lp-green)] hover:bg-[var(--lp-green-soft)] disabled:opacity-50">
              <CheckCheck aria-hidden className="h-4 w-4" />Mark all read
            </button>
          )}
        </div>

        <div className="max-h-[min(460px,65vh)] overflow-y-auto overscroll-contain">
          {isLoading ? (
            <div aria-hidden className="space-y-4 px-4 py-4">
              {[0, 1, 2].map((k) => <div key={k} className="flex gap-3"><span className="h-8 w-8 animate-pulse rounded-[4px] bg-[rgba(22,20,15,0.08)] motion-reduce:animate-none" /><span className="flex-1 space-y-2 pt-1"><span className="block h-3 w-3/4 animate-pulse rounded-[2px] bg-[rgba(22,20,15,0.08)] motion-reduce:animate-none" /><span className="block h-3 w-1/2 animate-pulse rounded-[2px] bg-[rgba(22,20,15,0.06)] motion-reduce:animate-none" /></span></div>)}
            </div>
          ) : isError && !data ? (
            <div role="alert" className="px-4 py-8 text-center text-[14px]">
              <p className="text-[var(--lp-signal)]">Notifications could not be loaded.</p>
              <button type="button" onClick={() => void refetch()} className="lp-focus lp-link mt-1 font-medium text-[var(--lp-green)]">Try again</button>
            </div>
          ) : items.length === 0 ? (
            <div className="px-6 py-10 text-center">
              <BellOff aria-hidden className="mx-auto h-6 w-6 text-[var(--lp-muted)]" />
              <p className="mt-3 text-[15px] font-medium">You are all caught up</p>
              <p className="mx-auto mt-1 max-w-[30ch] text-[13px] leading-relaxed text-[var(--lp-muted)]">New applications, interviews and offers will show up here.</p>
            </div>
          ) : groups.map((g) => (
            <section key={g.label} aria-label={g.label}>
              <h3 className="sticky top-0 z-[1] border-b border-[var(--lp-line)] bg-[var(--lp-paper)] px-4 py-1.5 text-[12px] font-medium text-[var(--lp-muted)]">{g.label}</h3>
              <ul className="divide-y divide-[var(--lp-line)]">{g.list.map((n) => <Item key={n.id} n={n} onOpen={openItem} />)}</ul>
            </section>
          ))}
        </div>

        <div className="border-t border-[var(--lp-line)] bg-[var(--lp-paper-2)] px-4 py-2.5 text-center">
          <button type="button" onClick={() => { setLocation("/notifications"); setOpen(false); }} className="lp-focus lp-link text-[13px] font-medium text-[var(--lp-green)]">See all notifications</button>
        </div>
      </PopoverContent>
    </Popover>
  );
}
