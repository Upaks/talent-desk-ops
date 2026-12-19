import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useLocation } from "wouter";
import { format, formatDistanceToNowStrict } from "date-fns";
import { CalendarClock, Loader2, RotateCcw, Search, Video } from "lucide-react";
import AppShell from "@/components/layout/app-shell";
import NotificationBell from "@/components/notifications/notification-bell";
import CandidateDetailDialog from "@/components/candidates/candidate-detail-dialog";
import RescheduleDialog from "@/components/interview/reschedule-dialog";
import ChangeInterviewerDialog from "@/components/interview/change-interviewer-dialog";
import InterviewRow from "@/components/interviews/interview-row";
import { useFeedback } from "@/components/interviews/use-feedback";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { btnDanger, btnQuiet, dialogCls, dialogDescCls, dialogHeaderCls, dialogTitleCls, footerCls } from "@/components/jobs/jobs-ui";
import type { Candidate, Interview } from "@/types";
import { apiJson, queryClient } from "@/lib/queryClient";
import { refreshCandidates } from "@/lib/candidate-actions";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/hooks/use-auth";
import { canDecideCandidates, canEditCandidates } from "@/lib/candidate-status";
import { groupLabel, inRange, inView, isOpen, needsCloseout, sortFor, TYPE_LABEL, type DateRange, type View } from "@/lib/interview-rules";
import "@/components/candidates/candidate-ui";

const PAGE = 25;
const select = "lp-focus h-10 w-full rounded-[3px] border border-[var(--lp-line-strong)] bg-[var(--lp-card)] px-3 text-[14px] text-[var(--lp-ink)] focus:border-[var(--lp-green)]";
const https = (u?: string | null) => (u && /^https:\/\//i.test(u) ? u : null);

const VIEWS: { value: View; label: string }[] = [
  { value: "upcoming", label: "Upcoming" }, { value: "closeout", label: "To close out" }, { value: "completed", label: "Completed" },
  { value: "cancelled", label: "Cancelled" }, { value: "all", label: "All" },
];
const EMPTY: Record<View, { title: string; body: string }> = {
  upcoming: { title: "Nothing coming up", body: "Interviews you schedule, or that candidates book from their invitation link, appear here." },
  closeout: { title: "Nothing to close out", body: "Interviews whose planned time has passed without being completed or evaluated would be listed here." },
  completed: { title: "No completed interviews yet", body: "An interview is completed when it is marked as done or an evaluation is submitted." },
  cancelled: { title: "Nothing cancelled", body: "Cancelled interviews and no-shows stay here as history." },
  all: { title: "No interviews yet", body: "Schedule one from a candidate's profile, or invite a candidate to pick a time." },
};

export default function Interviews() {
  const { user } = useAuth();
  const { toast } = useToast();
  const [, navigate] = useLocation();
  const canManage = canEditCandidates(user?.role);
  const decide = canDecideCandidates(user?.role);

  const { data, isLoading, isError, refetch } = useQuery<Interview[]>({ queryKey: ["/api/interviews?limit=200"], staleTime: 0 });
  const interviews = useMemo(() => (Array.isArray(data) ? data : []), [data]);
  // the interview list does not carry the job, so it is matched from the candidate list when that person is in it
  const { data: cands } = useQuery<{ items: Candidate[] }>({ queryKey: ["/api/candidates?limit=200"] });
  const jobOf = useMemo(() => new Map((cands?.items ?? []).map((c) => [c.id, c.jobTitle ?? c.job?.title ?? null] as const)), [cands]);

  const [view, setView] = useState<View>("upcoming");
  const [range, setRange] = useState<DateRange>("any");
  const [who, setWho] = useState("all");
  const [type, setType] = useState("all");
  const [q, setQ] = useState("");
  const [waiting, setWaiting] = useState(false);
  const [shown, setShown] = useState(PAGE);
  const [candidateId, setCandidateId] = useState<string | null>(null);
  const [moving, setMoving] = useState<Interview | null>(null);
  const [cancelling, setCancelling] = useState<Interview | null>(null);
  const [reassigning, setReassigning] = useState<Interview | null>(null);

  // a tick so "needs closing out" and "in 2 hours" stay true while the page is open
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 60_000); return () => clearInterval(t); }, []);

  const interviewers = useMemo(() => {
    const m = new Map<string, string>();
    interviews.forEach((i) => { if (i.interviewerId) m.set(i.interviewerId, i.interviewerName ?? "Former member"); });
    return Array.from(m.entries()).sort((a, b) => a[1].localeCompare(b[1]));
  }, [interviews]);

  const counts = useMemo(() => {
    const c = { upcoming: 0, closeout: 0, completed: 0, cancelled: 0, all: interviews.length, today: 0, week: 0, waiting: 0 };
    for (const i of interviews) {
      if (inView(i, "upcoming", now)) c.upcoming++;
      if (inView(i, "closeout", now)) c.closeout++;
      if (inView(i, "completed", now)) c.completed++;
      if (inView(i, "cancelled", now)) c.cancelled++;
      if (inView(i, "upcoming", now) && inRange(i, "today", new Date(now))) c.today++;
      if (inView(i, "upcoming", now) && inRange(i, "week", new Date(now))) c.week++;
      if (i.status === "pending") c.waiting++;
    }
    return c;
  }, [interviews, now]);

  const next = useMemo(() => sortFor(interviews.filter((i) => inView(i, "upcoming", now) && i.status === "scheduled" && i.scheduledAt && new Date(i.scheduledAt).getTime() > now), "upcoming")[0], [interviews, now]);

  const needle = q.trim().toLowerCase();
  const list = useMemo(() => sortFor(interviews.filter((i) =>
    inView(i, view, now) && inRange(i, range, new Date(now)) && (who === "all" || (who === "me" ? i.interviewerId === user?.id : i.interviewerId === who)) && (type === "all" || i.type === type) && (!waiting || i.status === "pending") &&
    (!needle || [i.candidateName, i.interviewerName, jobOf.get(i.candidateId)].some((s) => s?.toLowerCase().includes(needle)))), view), [interviews, view, range, who, type, needle, waiting, jobOf, user?.id, now]);
  useEffect(() => setShown(PAGE), [view, range, who, type, needle, waiting]);
  const page = list.slice(0, shown);
  // feedback marks are only fetched for completed rows, at most 25 at a time
  const feedback = useFeedback(page.filter((i) => i.status === "completed").slice(0, 25), true);
  const filtered = range !== "any" || who !== "all" || type !== "all" || needle !== "" || waiting;
  const reset = () => { setRange("any"); setWho("all"); setType("all"); setQ(""); setWaiting(false); };

  const groups = useMemo(() => {
    const out: { label: string; rows: Interview[] }[] = [];
    for (const i of page) { const l = groupLabel(i, view); const last = out[out.length - 1]; if (last && last.label === l) last.rows.push(i); else out.push({ label: l, rows: [i] }); }
    return out;
  }, [page, view]);

  const after = () => { queryClient.invalidateQueries({ predicate: (k) => typeof k.queryKey[0] === "string" && ((k.queryKey[0] as string).startsWith("/api/interviews") || (k.queryKey[0] as string).startsWith("/api/analytics")) }); refreshCandidates(); };
  const cancel = useMutation({
    mutationFn: (id: string) => apiJson("DELETE", `/api/interviews/${id}`),
    onSuccess: () => { after(); setCancelling(null); toast({ title: "Interview cancelled" }); },
    onError: (e: Error) => { setCancelling(null); toast({ title: "Could not cancel", description: e.message, variant: "destructive" }); },
  });
  const complete = useMutation({
    mutationFn: (id: string) => apiJson("POST", `/api/interviews/${id}/complete`, {}),
    onSuccess: () => { after(); toast({ title: "Interview marked as completed" }); },
    onError: (e: Error) => toast({ title: "Could not complete", description: e.message, variant: "destructive" }),
  });

  const actions = (i: Interview) => ({
    canManage, canGrade: i.interviewerId === user?.id || decide,
    onDetails: (x: Interview) => navigate(`/interviews/${x.id}`), onCandidate: (x: Interview) => setCandidateId(x.candidateId),
    onReschedule: setMoving, onChangeInterviewer: setReassigning, onComplete: (x: Interview) => complete.mutate(x.id), onCancel: setCancelling,
  });

  const stat = (label: string, n: number, on: () => void, active: boolean) => (
    <button type="button" onClick={() => { setQ(""); setWho("all"); setType("all"); on(); }} aria-pressed={active} className={`lp-focus rounded-[3px] px-3 py-2 text-left transition-colors ${active ? "bg-[var(--lp-green-soft)]" : "hover:bg-[rgba(22,20,15,0.05)]"}`}>
      <span className="lp-serif lp-tab block text-[30px] leading-none text-[var(--lp-ink)]">{n}</span>
      <span className="mt-1 block text-[13px] text-[var(--lp-muted)]">{label}</span>
    </button>
  );
  const nextAt = next?.scheduledAt ? new Date(next.scheduledAt) : null;
  const call = next ? https(next.videoUrl) : null;

  return (
    <AppShell>
      <div className="mx-auto w-full max-w-[1280px] px-4 pb-14 pt-5 sm:px-6 lg:px-8">
        <header className="mb-5 flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
          <div className="min-w-0">
            <h1 className="lp-serif text-[34px] leading-none text-[var(--lp-ink)]">Interviews</h1>
            <p className="mt-2 max-w-[62ch] text-[14px] leading-relaxed text-[var(--lp-muted)]">Who is meeting whom, what still needs closing out, and where feedback is outstanding.</p>
          </div>
          <NotificationBell />
        </header>

        <section aria-label="Overview" className="mb-5 grid gap-x-2 gap-y-4 rounded-[4px] border border-[var(--lp-line)] bg-[var(--lp-card)] p-3 md:grid-cols-[auto_1fr] md:items-center md:p-4">
          <div className="flex flex-wrap gap-1">
            {stat("Today", counts.today, () => { setView("upcoming"); setRange("today"); setWaiting(false); }, view === "upcoming" && range === "today" && !waiting)}
            {stat("Next 7 days", counts.week, () => { setView("upcoming"); setRange("week"); setWaiting(false); }, view === "upcoming" && range === "week" && !waiting)}
            {stat("Waiting for a time", counts.waiting, () => { setView("upcoming"); setRange("any"); setWaiting(true); }, waiting)}
            {stat("To close out", counts.closeout, () => { setView("closeout"); setRange("any"); setWaiting(false); }, view === "closeout")}
          </div>
          <div className="min-w-0 border-t border-[var(--lp-line)] pt-3 md:border-l md:border-t-0 md:pl-5 md:pt-0">
            {next && nextAt ? (
              <>
                <p className="text-[13px] text-[var(--lp-muted)]">Next up</p>
                <p className="mt-0.5 truncate text-[16px] font-medium text-[var(--lp-ink)]">{next.candidateName ?? "Candidate"}<span className="font-normal text-[var(--lp-muted)]"> · {TYPE_LABEL[next.type]}{next.interviewerName ? ` with ${next.interviewerName}` : ""}</span></p>
                <p className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[14px] text-[var(--lp-ink-2)]">
                  <span className="lp-tab">{format(nextAt, "EEEE d MMM, HH:mm")} · in {formatDistanceToNowStrict(nextAt)}</span>
                  {call && <a href={call} target="_blank" rel="noopener noreferrer" className="lp-focus lp-link inline-flex items-center gap-1.5 font-medium text-[var(--lp-green)]"><Video aria-hidden className="h-4 w-4" />Join the call</a>}
                </p>
              </>
            ) : <p className="text-[14px] text-[var(--lp-muted)]">{isLoading ? "Loading the schedule…" : "No interview with a set time is coming up."}</p>}
          </div>
        </section>

        <nav aria-label="Interview view" className="mb-4 flex flex-wrap gap-x-6 gap-y-1 border-b border-[var(--lp-line)]">
          {VIEWS.map((v) => (
            <button key={v.value} aria-current={view === v.value ? "page" : undefined} type="button" onClick={() => { setView(v.value); if (v.value !== view) { setRange("any"); setWaiting(false); } }}
              className={`lp-focus -mb-px border-b-2 px-0.5 pb-2.5 pt-1 text-[14px] font-medium transition-colors ${view === v.value ? "border-[var(--lp-green)] text-[var(--lp-ink)]" : "border-transparent text-[var(--lp-muted)] hover:text-[var(--lp-ink)]"}`}>
              {v.label}<span className="lp-tab ml-1.5 text-[13px] font-normal text-[var(--lp-muted)]">{counts[v.value]}</span>
            </button>
          ))}
        </nav>

        <div className="mb-4 grid grid-cols-3 gap-3 md:grid-cols-[minmax(0,1.5fr)_repeat(3,minmax(0,1fr))]">
          <div className="relative col-span-3 md:col-span-1">
            <Search aria-hidden className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--lp-muted)]" />
            <input type="search" value={q} onChange={(e) => setQ(e.target.value)} maxLength={100} placeholder="Search candidate, job or interviewer" aria-label="Search interviews"
              className="lp-focus h-10 w-full rounded-[3px] border border-[var(--lp-line-strong)] bg-[var(--lp-card)] pl-9 pr-3 text-[14px] text-[var(--lp-ink)] placeholder:text-[rgba(107,102,91,0.75)] focus:border-[var(--lp-green)]" />
          </div>
          <select aria-label="Interviewer" value={who} onChange={(e) => setWho(e.target.value)} className={select}>
            <option value="all">All interviewers</option>
            <option value="me">My interviews</option>
            {interviewers.filter(([id]) => id !== user?.id).map(([id, n]) => <option key={id} value={id}>{n}</option>)}
          </select>
          <select aria-label="Type" value={type} onChange={(e) => setType(e.target.value)} className={select}>
            <option value="all">Any type</option>
            {Object.entries(TYPE_LABEL).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
          <select aria-label="Date" value={range} onChange={(e) => setRange(e.target.value as DateRange)} className={select}>
            <option value="any">Any date</option><option value="today">Today</option><option value="week">Next 7 days</option><option value="past30">Last 30 days</option>
          </select>
        </div>
        {filtered && <p className="mb-3 text-[13px] text-[var(--lp-muted)]">Filters are on. <button type="button" onClick={reset} className="lp-focus lp-link inline-flex items-center gap-1 font-medium text-[var(--lp-green)]"><RotateCcw aria-hidden className="h-3.5 w-3.5" />Clear filters</button></p>}
        {interviews.length >= 200 && <p className="mb-3 text-[13px] text-[var(--lp-muted)]">Showing the 200 most recent interviews.</p>}

        {isLoading && !data ? (
          <div role="status" aria-busy="true" className="overflow-hidden rounded-[4px] border border-[var(--lp-line)] bg-[var(--lp-card)]">
            <span className="sr-only">Loading interviews</span>{[0, 1, 2, 3, 4].map((n) => <div key={n} className="flex items-center gap-4 border-b border-[var(--lp-line)] px-5 py-4 last:border-b-0"><div className="h-9 w-20 animate-pulse rounded-[2px] bg-[rgba(22,20,15,0.08)] motion-reduce:animate-none" /><div className="h-9 w-9 animate-pulse rounded-full bg-[rgba(22,20,15,0.08)] motion-reduce:animate-none" /><div className="h-4 w-56 animate-pulse rounded-[2px] bg-[rgba(22,20,15,0.08)] motion-reduce:animate-none" /></div>)}
          </div>
        ) : isError ? (
          <div role="alert" className="rounded-[4px] border border-[var(--lp-line)] bg-[var(--lp-card)] px-5 py-8">
            <p className="text-[15px] text-[var(--lp-signal)]">Interviews could not be loaded.</p>
            <button type="button" onClick={() => void refetch()} className="lp-focus lp-link mt-2 text-[14px] font-medium text-[var(--lp-green)]">Try again</button>
          </div>
        ) : list.length === 0 ? (
          <div className="rounded-[4px] border border-dashed border-[var(--lp-line-strong)] px-6 py-14 text-center">
            <CalendarClock aria-hidden className="mx-auto mb-3 h-6 w-6 text-[var(--lp-muted)]" />
            <p className="lp-serif text-[28px] leading-tight">{filtered ? "No interview matches" : EMPTY[view].title}</p>
            <p className="mx-auto mt-2 max-w-[48ch] text-[14px] leading-relaxed text-[var(--lp-muted)]">{filtered ? "Try a different search, person, type or date." : EMPTY[view].body}</p>
            {filtered && <button type="button" onClick={reset} className="lp-focus mt-5 inline-flex h-10 items-center gap-2 rounded-[3px] border border-[var(--lp-line-strong)] bg-[var(--lp-card)] px-4 text-[14px] font-medium hover:border-[var(--lp-ink)]"><RotateCcw aria-hidden className="h-4 w-4" />Clear filters</button>}
          </div>
        ) : (
          <div className="space-y-6">
            {groups.map((g) => (
              <section key={g.label} aria-label={g.label}>
                <h2 className={`mb-2 text-[13px] font-medium ${g.label === "Past their planned time" ? "text-[var(--lp-signal)]" : "text-[var(--lp-muted)]"}`}>{g.label}<span className="lp-tab ml-2 font-normal">{g.rows.length}</span></h2>
                <ul className="overflow-hidden rounded-[4px] border border-[var(--lp-line)] bg-[var(--lp-card)]">
                  {g.rows.map((i) => (
                    <InterviewRow key={i.id} interview={i} jobTitle={jobOf.get(i.candidateId)} feedback={feedback.get(i.id)} mine={i.interviewerId === user?.id} decide={decide}
                      actions={actions(i)} onOpen={() => navigate(`/interviews/${i.id}`)} />
                  ))}
                </ul>
              </section>
            ))}
            {list.length > page.length && (
              <div className="flex justify-center">
                <button type="button" onClick={() => setShown((n) => n + PAGE)} className="lp-focus inline-flex h-10 items-center rounded-[3px] border border-[var(--lp-line-strong)] bg-[var(--lp-card)] px-5 text-[14px] font-medium hover:border-[var(--lp-ink)]">
                  Show more <span className="lp-tab ml-2 font-normal text-[var(--lp-muted)]">{page.length} of {list.length}</span>
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      <CandidateDetailDialog candidateId={candidateId} isOpen={!!candidateId} onClose={() => setCandidateId(null)} />
      {reassigning && <ChangeInterviewerDialog key={reassigning.id} interview={reassigning} open onOpenChange={(o) => { if (!o) setReassigning(null); }} />}
      {moving && <RescheduleDialog key={moving.id} interview={moving} open onOpenChange={(o) => { if (!o) setMoving(null); }} />}
      <Dialog open={!!cancelling} onOpenChange={(o) => { if (!o && !cancel.isPending) setCancelling(null); }}>
        <DialogContent className={`${dialogCls} sm:max-w-[480px]`}>
          <DialogHeader className={dialogHeaderCls}>
            <DialogTitle className={dialogTitleCls}>Cancel this interview?</DialogTitle>
            <DialogDescription className={dialogDescCls}>The interview with {cancelling?.candidateName ?? "the candidate"} is marked cancelled and stays in the history. They are not emailed. Any earlier booking link they were sent stopped working once an interview was scheduled, so invite them again if they should rebook.</DialogDescription>
          </DialogHeader>
          <div className={footerCls}>
            <button type="button" className={btnQuiet} onClick={() => setCancelling(null)} disabled={cancel.isPending}>Keep it</button>
            <button type="button" className={btnDanger} disabled={cancel.isPending} onClick={() => cancelling && cancel.mutate(cancelling.id)}>
              {cancel.isPending ? (<><Loader2 aria-hidden className="h-4 w-4 animate-spin" />Cancelling…</>) : "Cancel interview"}
            </button>
          </div>
        </DialogContent>
      </Dialog>
    </AppShell>
  );
}
