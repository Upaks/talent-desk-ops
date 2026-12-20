import { useEffect, useMemo, useState } from "react";
import { useLocation } from "wouter";
import { useInfiniteQuery, useQueryClient, type InfiniteData } from "@tanstack/react-query";
import { BellOff, Check, CheckCheck, ChevronRight, Loader2, Search } from "lucide-react";
import AppShell from "@/components/layout/app-shell";
import NotificationBell from "@/components/notifications/notification-bell";
import { SectionError, Skeleton } from "@/components/dashboard/section";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { useToast } from "@/hooks/use-toast";
import { apiJson } from "@/lib/queryClient";
import { useMarkAllRead, useMarkRead, type AppNotification, type NotificationList } from "@/lib/notifications";
import { CATEGORIES, categoryOf, dayHeading, destinationOf, fullDate, iconFor, isBadNews, isCategory, timeOf, type CategoryKey } from "@/components/notifications/notification-model";
import { btnOutline, btnPrimary } from "@/components/jobs/jobs-ui";

const PAGE = 40;
// the key starts with the notifications path, so marking something read refreshes this list too
const FEED_KEY = ["/api/notifications?feed=page"] as const;
type Feed = InfiniteData<NotificationList, string | null>;

function readFilters() {
  const p = new URLSearchParams(window.location.search);
  const c = p.get("c");
  return { cat: (isCategory(c) ? c : null) as CategoryKey | null, unreadOnly: p.get("u") === "1" };
}

function Row({ n, onOpen, onRead }: { n: AppNotification; onOpen: (n: AppNotification) => void; onRead: (n: AppNotification) => void }) {
  const Icon = iconFor(n.type);
  const dest = destinationOf(n);
  const bad = isBadNews(n.type);
  const chip = n.read ? "border-[var(--lp-line)] text-[var(--lp-muted)]"
    : bad ? "border-[var(--lp-signal)] bg-[rgba(200,68,43,0.08)] text-[var(--lp-signal)]"
    : "border-[var(--lp-green)] bg-[var(--lp-green-soft)] text-[var(--lp-green)]";
  const cat = CATEGORIES.find((c) => c.key === categoryOf(n.type))!;
  return (
    <li className="group relative flex items-stretch hover:bg-[var(--lp-paper)]">
      {!n.read && <span aria-hidden className={`absolute inset-y-0 left-0 w-[3px] ${bad ? "bg-[var(--lp-signal)]" : "bg-[var(--lp-green)]"}`} />}
      <button type="button" onClick={() => onOpen(n)} className="lp-focus grid min-w-0 flex-1 grid-cols-[2.25rem_minmax(0,1fr)] gap-x-3.5 px-4 py-3.5 text-left sm:px-5">
        <span aria-hidden className={`grid h-9 w-9 place-items-center rounded-[4px] border ${chip}`}><Icon className="h-[18px] w-[18px]" /></span>
        <span className="min-w-0">
          <span className="flex items-baseline justify-between gap-3">
            <span className={`text-[15px] leading-snug ${n.read ? "text-[var(--lp-ink-2)]" : "font-medium text-[var(--lp-ink)]"}`}>
              {!n.read && <span className="sr-only">Unread: </span>}{n.title}
            </span>
            <time dateTime={n.createdAt} title={fullDate(n.createdAt)} className="lp-tab shrink-0 whitespace-nowrap text-[12px] text-[var(--lp-muted)]">{timeOf(n.createdAt)}</time>
          </span>
          {n.message && <span className="mt-0.5 block max-w-[68ch] break-words text-[14px] leading-snug text-[var(--lp-muted)]">{n.message}</span>}
          <span className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[12px] text-[var(--lp-muted)]">
            <span>{cat.label}</span>
            {dest && <span className="inline-flex items-center gap-0.5 font-medium text-[var(--lp-green)]">{dest.label}<ChevronRight aria-hidden className="h-3.5 w-3.5" /></span>}
          </span>
        </span>
      </button>
      {n.read ? <span aria-hidden className="mr-2 w-8 shrink-0 sm:mr-3" /> : (
        <button type="button" onClick={() => onRead(n)} aria-label={`Mark as read: ${n.title}`} title="Mark as read"
          className="lp-focus mr-2 mt-3 grid h-8 w-8 shrink-0 place-items-center self-start rounded-[3px] text-[var(--lp-muted)] transition-colors hover:bg-[rgba(22,20,15,0.07)] hover:text-[var(--lp-ink)] sm:mr-3">
          <Check aria-hidden className="h-4 w-4" />
        </button>
      )}
    </li>
  );
}

export default function Notifications() {
  const [, setLocation] = useLocation();
  const qc = useQueryClient();
  const { toast } = useToast();
  const init = useMemo(readFilters, []);
  const [cat, setCat] = useState<CategoryKey | null>(init.cat);
  const [unreadOnly, setUnreadOnly] = useState(init.unreadOnly);
  const [q, setQ] = useState("");
  const [confirmAll, setConfirmAll] = useState(false);
  const markRead = useMarkRead();
  const markAll = useMarkAllRead();

  const feed = useInfiniteQuery<NotificationList, Error, Feed, readonly string[], string | null>({
    queryKey: FEED_KEY, initialPageParam: null, staleTime: 0, refetchInterval: 30_000,
    queryFn: ({ pageParam }) => apiJson<NotificationList>("GET", `/api/notifications?limit=${PAGE}${pageParam ? `&before=${encodeURIComponent(pageParam)}` : ""}`),
    // one millisecond of slack, because the database keeps finer time than the browser; repeats are removed below
    getNextPageParam: (last) => {
      if (last.items.length < PAGE) return undefined;
      const t = Date.parse(last.items[last.items.length - 1].createdAt);
      return isNaN(t) ? undefined : new Date(t + 1).toISOString();
    },
  });

  useEffect(() => {
    const p = new URLSearchParams(window.location.search);
    cat ? p.set("c", cat) : p.delete("c"); unreadOnly ? p.set("u", "1") : p.delete("u");
    const s = p.toString();
    window.history.replaceState(window.history.state, "", `${window.location.pathname}${s ? `?${s}` : ""}${window.location.hash}`);
  }, [cat, unreadOnly]);

  const all = useMemo(() => {
    const seen = new Set<string>(); const out: AppNotification[] = [];
    for (const pg of feed.data?.pages ?? []) for (const n of pg.items) if (!seen.has(n.id)) { seen.add(n.id); out.push(n); }
    return out;
  }, [feed.data]);
  const unread = feed.data?.pages[0]?.unread ?? 0;

  const counts = useMemo(() => {
    const m: Record<string, { all: number; unread: number }> = {};
    for (const n of all) { const k = categoryOf(n.type); (m[k] ??= { all: 0, unread: 0 }).all++; if (!n.read) m[k].unread++; }
    return m;
  }, [all]);

  const needle = q.trim().toLowerCase();
  const shown = useMemo(() => all.filter((n) =>
    (!cat || categoryOf(n.type) === cat) && (!unreadOnly || !n.read) &&
    (!needle || `${n.title} ${n.message ?? ""}`.toLowerCase().includes(needle))), [all, cat, unreadOnly, needle]);

  const groups = useMemo(() => {
    const g: { key: string; label: string; list: AppNotification[] }[] = [];
    for (const n of shown) { const d = dayHeading(n.createdAt); const last = g[g.length - 1]; if (last && last.key === d.key) last.list.push(n); else g.push({ ...d, list: [n] }); }
    return g;
  }, [shown]);

  /** Show it as read straight away, then let the server confirm. */
  const markLocal = (id: string | "all") => { void qc.cancelQueries({ queryKey: FEED_KEY }); qc.setQueryData<Feed>(FEED_KEY, (d) => {
    if (!d) return d;
    let flipped = 0;
    const pages = d.pages.map((pg) => ({ ...pg, items: pg.items.map((n) => { if (!n.read && (id === "all" || n.id === id)) { flipped++; return { ...n, read: true }; } return n; }) }));
    if (pages[0]) pages[0] = { ...pages[0], unread: id === "all" ? 0 : Math.max(0, pages[0].unread - flipped) };
    return { ...d, pages };
  }); };
  const readOne = (n: AppNotification) => { if (n.read) return; markLocal(n.id); markRead.mutate(n.id, { onError: () => { void feed.refetch(); toast({ title: "Could not mark it as read", description: "Please try again.", variant: "destructive" }); } }); };
  const open = (n: AppNotification) => { readOne(n); const d = destinationOf(n); if (d) setLocation(d.path); };
  const readAll = () => {
    setConfirmAll(false);
    markLocal("all");
    markAll.mutate(undefined, {
      onSuccess: () => toast({ title: "All marked as read" }),
      onError: () => { void feed.refetch(); toast({ title: "Could not mark them as read", description: "Please try again.", variant: "destructive" }); },
    });
  };

  const filtered = !!cat || unreadOnly || !!needle;
  const clear = () => { setCat(null); setUnreadOnly(false); setQ(""); };
  const present = CATEGORIES.filter((c) => c.key !== "other" || (counts.other?.all ?? 0) > 0);
  const navBtn = (active: boolean) => `lp-focus flex w-full items-center gap-2.5 rounded-[3px] px-2.5 py-2 text-left text-[14px] transition-colors ${active ? "bg-[var(--lp-ink)] text-[var(--lp-paper)]" : "text-[var(--lp-ink-2)] hover:bg-[rgba(22,20,15,0.06)]"}`;
  const num = (active: boolean, n: number | undefined, hot = false) => n === undefined ? null : <span className={`lp-tab ml-auto text-[12px] ${active ? "opacity-80" : hot && n > 0 ? "font-semibold text-[var(--lp-signal)]" : "text-[var(--lp-muted)]"}`}>{n}</span>;

  const empty = all.length === 0;

  return (
    <AppShell>
      <div className="lp-root mx-auto max-w-[1180px] px-4 pb-14 pt-5 sm:px-6 lg:px-8">
        <header className="mb-6 flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <h1 className="lp-serif text-[34px] leading-none text-[var(--lp-ink)]">Notifications</h1>
            <p className="mt-2 max-w-[62ch] text-[14px] leading-relaxed text-[var(--lp-muted)]">What has happened across your workspace: applications, interviews and offers. Everyone on the team sees the same list; what you have read is kept for you alone.</p>
          </div>
          <NotificationBell />
        </header>

        {feed.isLoading ? <Skeleton rows={6} />
          : feed.isError && !feed.data ? <SectionError onRetry={() => void feed.refetch()} error={feed.error} />
          : empty ? (
            <section className="rounded-[4px] border border-[var(--lp-line)] bg-[var(--lp-card)] px-6 py-12 text-center">
              <span aria-hidden className="mx-auto grid h-12 w-12 place-items-center rounded-[4px] border border-[var(--lp-line)] bg-[var(--lp-paper)] text-[var(--lp-green)]"><BellOff className="h-6 w-6" /></span>
              <h2 className="lp-serif mt-4 text-[28px] leading-tight">Nothing yet</h2>
              <p className="mx-auto mt-2 max-w-[46ch] text-[14px] leading-relaxed text-[var(--lp-muted)]">New applications, booked and reassigned interviews, and offers that are accepted or declined will appear here as they happen.</p>
            </section>
          ) : (
            <div className="grid grid-cols-[minmax(0,1fr)] gap-x-10 gap-y-5 lg:grid-cols-[210px_minmax(0,1fr)]">
              <nav aria-label="Filter notifications" className="min-w-0 lg:sticky lg:top-5 lg:self-start">
                <ul className="-mx-4 flex gap-1.5 overflow-x-auto px-4 pb-1 sm:-mx-6 sm:px-6 lg:mx-0 lg:block lg:space-y-0.5 lg:overflow-visible lg:px-0 lg:pb-0 [&>li]:shrink-0">
                  <li><button type="button" aria-pressed={!cat && !unreadOnly} onClick={() => { setCat(null); setUnreadOnly(false); }} className={navBtn(!cat && !unreadOnly)}>Everything{num(!cat && !unreadOnly, undefined)}</button></li>
                  <li><button type="button" aria-pressed={unreadOnly} onClick={() => setUnreadOnly((v) => !v)} className={navBtn(unreadOnly)}>Unread{num(unreadOnly, unread, true)}</button></li>
                  <li aria-hidden className="mx-1 hidden h-px bg-[var(--lp-line)] lg:my-2 lg:block" />
                  {present.map((c) => {
                    const on = cat === c.key; const Icon = c.icon;
                    return (
                      <li key={c.key}>
                        <button type="button" aria-pressed={on} onClick={() => setCat(on ? null : c.key)} className={navBtn(on)}>
                          <Icon aria-hidden className="h-4 w-4 shrink-0 opacity-75" />{c.label}{(counts[c.key]?.unread ?? 0) > 0 ? num(on, counts[c.key].unread, true) : null}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </nav>

              <section aria-label="Notifications" className="min-w-0">
                <div className="mb-4 flex flex-wrap items-center gap-3">
                  <div className="relative min-w-[200px] flex-1 sm:max-w-[340px]">
                    <Search aria-hidden className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--lp-muted)]" />
                    <input type="search" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search notifications" placeholder="Search notifications" className="lp-focus h-10 w-full rounded-[3px] border border-[var(--lp-line-strong)] bg-[var(--lp-card)] pl-9 pr-3 text-[14px] placeholder:text-[var(--lp-muted)]" />
                  </div>
                  <p className="text-[13px] text-[var(--lp-muted)]" aria-live="polite">{unread > 0 ? `${unread} unread` : "All read"}</p>
                  {unread > 0 && (
                    <button type="button" onClick={() => setConfirmAll(true)} disabled={markAll.isPending} className={`${btnOutline} ml-auto`}>
                      {markAll.isPending ? <Loader2 aria-hidden className="h-4 w-4 animate-spin" /> : <CheckCheck aria-hidden className="h-4 w-4" />}Mark all as read
                    </button>
                  )}
                </div>

                {feed.isError && <p role="alert" className="mb-4 rounded-[4px] border border-[var(--lp-signal)] bg-[rgba(200,68,43,0.07)] px-4 py-2.5 text-[13px]">The list could not be refreshed, so it may be out of date. <button type="button" onClick={() => void feed.refetch()} className="lp-focus lp-link font-medium underline">Try again</button></p>}

                {shown.length === 0 ? (
                  <div className="rounded-[4px] border border-[var(--lp-line)] bg-[var(--lp-card)] px-6 py-12 text-center">
                    <p className="text-[16px] font-medium">{unreadOnly && !cat && !needle ? "You are all caught up" : "No notifications match"}</p>
                    <p className="mx-auto mt-1 max-w-[44ch] text-[14px] leading-relaxed text-[var(--lp-muted)]">
                      {unreadOnly && !cat && !needle ? feed.hasNextPage ? "Nothing unread in what is loaded. Load older to check further back." : "Everything has been read." : needle && feed.hasNextPage ? "Only the notifications loaded so far are searched. Load older ones to look further back." : "Try another category or a different word."}
                    </p>
                    <div className="mt-4 flex flex-wrap justify-center gap-2">
                      {filtered && <button type="button" onClick={clear} className={btnOutline}>Show everything</button>}
                      {feed.hasNextPage && <button type="button" onClick={() => void feed.fetchNextPage()} disabled={feed.isFetchingNextPage} className={btnOutline}>{feed.isFetchingNextPage ? "Loading…" : "Load older"}</button>}
                    </div>
                  </div>
                ) : (
                  <div className="overflow-hidden rounded-[4px] border border-[var(--lp-line)] bg-[var(--lp-card)]">
                    {groups.map((g) => (
                      <section key={g.key} aria-label={g.label}>
                        <h2 className="sticky top-0 z-[1] border-b border-[var(--lp-line)] bg-[var(--lp-paper-2)] px-4 py-2 text-[12.5px] font-medium text-[var(--lp-ink-2)] sm:px-5">{g.label}</h2>
                        <ul className="divide-y divide-[var(--lp-line)] border-b border-[var(--lp-line)] last:border-b-0">
                          {g.list.map((n) => <Row key={n.id} n={n} onOpen={open} onRead={readOne} />)}
                        </ul>
                      </section>
                    ))}
                  </div>
                )}

                {shown.length > 0 && (
                  <div className="mt-5 text-center">
                    {feed.hasNextPage ? (
                      <button type="button" onClick={() => void feed.fetchNextPage()} disabled={feed.isFetchingNextPage} className={btnOutline}>
                        {feed.isFetchingNextPage ? <><Loader2 aria-hidden className="h-4 w-4 animate-spin" />Loading…</> : "Load older notifications"}
                      </button>
                    ) : <p className="text-[13px] text-[var(--lp-muted)]">That is everything, back to your first notification.</p>}
                    {feed.isFetchNextPageError && <p role="alert" className="mt-2 text-[13px] text-[var(--lp-signal)]">Older notifications could not be loaded. Please try again.</p>}
                  </div>
                )}
              </section>
            </div>
          )}
      </div>

      <AlertDialog open={confirmAll} onOpenChange={setConfirmAll}>
        <AlertDialogContent className="lp-root rounded-[6px] border-[var(--lp-line-strong)] bg-[var(--lp-card)] text-[var(--lp-ink)]">
          <AlertDialogHeader>
            <AlertDialogTitle className="lp-serif text-[26px] font-normal leading-tight">Mark all as read?</AlertDialogTitle>
            <AlertDialogDescription className="text-[14px] leading-relaxed text-[var(--lp-muted)]">This marks all {unread} unread notifications as read for you. Other people keep their own unread ones, and there is no way to mark them unread again.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className={btnOutline}>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={readAll} className={btnPrimary}>Mark all as read</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </AppShell>
  );
}
