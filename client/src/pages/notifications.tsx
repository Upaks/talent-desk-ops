import { useState } from "react";
import AppShell from "@/components/layout/app-shell";
import TopBar from "@/components/layout/top-bar";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { formatDistanceToNow } from "date-fns";
import { useLocation } from "wouter";
import { Loader2 } from "lucide-react";
import { useMarkAllRead, useMarkRead, useNotifications, notificationIcon, safePath, type AppNotification } from "@/lib/notifications";

export default function Notifications() {
  const [, setLocation] = useLocation();
  const [tab, setTab] = useState<"all" | "unread">("all");
  const { data, isLoading, isError } = useNotifications(100);
  const markRead = useMarkRead();
  const markAll = useMarkAllRead();
  const items = (data?.items ?? []).filter((n) => tab === "all" || !n.read);

  const open = (n: AppNotification) => { if (!n.read) markRead.mutate(n.id); const p = safePath(n.link); if (p) setLocation(p); };

  return (
    <AppShell>
      <TopBar title="Notifications" showNewHiringButton={false} />
      <div className="px-4 sm:px-6 lg:px-8 py-6 bg-slate-50 min-h-screen">
        <div className="max-w-3xl mx-auto">
          <div className="flex items-center justify-between mb-4">
            <Tabs value={tab} onValueChange={(v) => setTab(v as "all" | "unread")}>
              <TabsList><TabsTrigger value="all">All</TabsTrigger><TabsTrigger value="unread">Unread{data && data.unread > 0 && <Badge variant="secondary" className="ml-2">{data.unread}</Badge>}</TabsTrigger></TabsList>
            </Tabs>
            {data && data.unread > 0 && <Button variant="outline" size="sm" onClick={() => markAll.mutate()} disabled={markAll.isPending}>Mark all as read</Button>}
          </div>
          {isLoading ? <div className="flex justify-center py-12"><Loader2 className="h-8 w-8 animate-spin text-primary" /></div>
            : isError ? <p className="text-center py-8 text-destructive">Notifications could not be loaded. Please refresh the page.</p>
            : items.length === 0 ? <p className="text-center py-12 text-muted-foreground">{tab === "unread" ? "You are all caught up." : "No notifications yet."}</p>
            : (
              <ul className="bg-white rounded-lg border divide-y">
                {items.map((n) => (
                  <li key={n.id}>
                    <button onClick={() => open(n)} className={`w-full text-left px-4 py-4 flex gap-3 hover:bg-slate-50 ${n.read ? "" : "bg-blue-50"}`}>
                      <span aria-hidden className="text-xl">{notificationIcon(n.type)}</span>
                      <span className="flex-1 min-w-0">
                        <span className="flex items-center justify-between gap-2"><span className="font-medium">{n.title}</span>{!n.read && <Badge className="bg-blue-600">New</Badge>}</span>
                        <span className="block text-sm text-slate-600 mt-0.5">{n.message}</span>
                        <span className="block text-xs text-slate-400 mt-1">{formatDistanceToNow(new Date(n.createdAt), { addSuffix: true })}</span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
        </div>
      </div>
    </AppShell>
  );
}
