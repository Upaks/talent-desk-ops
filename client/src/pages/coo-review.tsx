import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Check, ChevronRight, Loader2, Search, ShieldCheck } from "lucide-react";
import AppShell from "@/components/layout/app-shell";
import NotificationBell from "@/components/notifications/notification-bell";
import OfferForm from "@/components/offers/offer-form";
import CandidateDetailDialog from "@/components/candidates/candidate-detail-dialog";
import BookingLinkDialog from "@/components/candidates/booking-link-dialog";
import { Avatar, StagePill } from "@/components/candidates/candidate-ui";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { SectionError, Skeleton } from "@/components/dashboard/section";
import DecisionPanel, { type DecisionAction } from "@/components/approvals/decision-panel";
import { ago, inTab, isAwaiting, TABS, type Tab } from "@/components/approvals/approval-model";
import { btnDanger, btnOutline, btnPrimary } from "@/components/jobs/jobs-ui";
import type { Candidate } from "@/types";
import { canDecideCandidates } from "@/lib/candidate-status";
import { useCandidateAction } from "@/lib/candidate-actions";
import { useAuth } from "@/hooks/use-auth";

const LIST_KEY = "/api/candidates?stage=review&limit=200";
interface Integration { provider: string; personal: boolean; userId: string | null; status: string; isEnabled: boolean }
const ALL_JOBS = "__all__";

function useWide() {
  const [w, setW] = useState(() => typeof window !== "undefined" && window.matchMedia("(min-width: 1024px)").matches);
  useEffect(() => { const m = window.matchMedia("(min-width: 1024px)"); const f = () => setW(m.matches); m.addEventListener("change", f); return () => m.removeEventListener("change", f); }, []);
  return w;
}

const COPY: Record<DecisionAction, { title: string; verb: string; text: (n: string, mail: string) => string }> = {
  "talent-pool": { title: "Add to the talent pool?", verb: "Add to talent pool", text: (n, mail) => `${n} will be moved to the talent pool. ${mail}` },
  reject: { title: "Reject this candidate?", verb: "Reject", text: (n, mail) => `${n} will be rejected. ${mail} You can reopen them later.` },
  reopen: { title: "Reopen this candidate?", verb: "Reopen", text: (n) => `${n} will go back to the screening list. No email is sent.` },
};

function readUrl() {
  const p = new URLSearchParams(window.location.search); const t = p.get("tab");
  return { tab: (TABS.some((x) => x.key === t) ? t : null) as Tab | null, id: p.get("c") };
}

export default function CooReview() {
  const { user } = useAuth();
  const canDecide = canDecideCandidates(user?.role);
  const wide = useWide();
  const init = useMemo(readUrl, []);
  const [tab, setTab] = useState<Tab | null>(init.tab);
  const [selId, setSelId] = useState<string | null>(init.id);
  const [q, setQ] = useState("");
  const [job, setJob] = useState(ALL_JOBS);
  const [offerFor, setOfferFor] = useState<Candidate | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [link, setLink] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<{ c: Candidate; action: DecisionAction } | null>(null);

  const list = useQuery<{ items: Candidate[]; total: number }>({ queryKey: [LIST_KEY] });
  const ints = useQuery<Integration[]>({ queryKey: ["/api/integrations"] });
  const all = list.data?.items ?? [];
  const gmailKnown = ints.isSuccess;
  const gmailOk = (ints.data ?? []).some((i) => i.provider === "gmail" && i.personal && i.userId === user?.id && i.status === "connected" && i.isEnabled);

  const counts = useMemo(() => Object.fromEntries(TABS.map((t) => [t.key, all.filter((c) => inTab(c, t.key)).length])) as Record<Tab, number>, [all]);
  // the page opens on what needs a decision; if nothing does, on everyone
  const activeTab: Tab = tab ?? "awaiting";
  const settled = useRef(false);
  useEffect(() => {
    if (settled.current || !list.data) return;
    settled.current = true;
    const target = init.id ? all.find((c) => c.id === init.id) : null;
    if (init.tab) return;
    if (target) setTab(TABS.find((t) => t.key !== "all" && inTab(target, t.key))?.key ?? "all");
    else if (counts.awaiting === 0) setTab("all");
  }, [list.data]); // eslint-disable-line react-hooks/exhaustive-deps
  const jobs = useMemo(() => Array.from(new Set(all.map((c) => c.jobTitle).filter((j): j is string => !!j))).sort(), [all]);
  const needle = q.trim().toLowerCase();
  const shown = useMemo(() => all.filter((c) => inTab(c, activeTab) && (job === ALL_JOBS || c.jobTitle === job) &&
    (!needle || `${c.name} ${c.email} ${c.jobTitle ?? ""}`.toLowerCase().includes(needle))), [all, activeTab, job, needle]);

  const selected = shown.find((c) => c.id === selId) ?? null;
  const lastIndex = useRef(0);
  useEffect(() => { const i = shown.findIndex((c) => c.id === selId); if (i >= 0) lastIndex.current = i; }, [shown, selId]);
  // on a wide screen the panel is always showing someone; after a decision the next person in line comes up
  useEffect(() => {
    if (!wide || list.isLoading || shown.length === 0) return;
    if (!shown.some((c) => c.id === selId)) setSelId(shown[Math.min(lastIndex.current, shown.length - 1)].id);
  }, [wide, shown, selId, list.isLoading]);

  useEffect(() => {
    const p = new URLSearchParams(window.location.search);
    tab ? p.set("tab", tab) : p.delete("tab"); selId ? p.set("c", selId) : p.delete("c");
    const s = p.toString();
    window.history.replaceState(window.history.state, "", `${window.location.pathname}${s ? `?${s}` : ""}${window.location.hash}`);
  }, [tab, selId]);

  const act = useCandidateAction(() => setConfirm(null), setLink);
  const mailNote = (a: DecisionAction) => a === "reopen" ? "" : !gmailKnown ? "They will be emailed if your Gmail is connected." : gmailOk ? "An email to them will be queued." : "Your Gmail is not connected, so no email will be sent to them.";

  const panel = selected && (
    <DecisionPanel key={selected.id} c={selected} canDecide={canDecide} onProfile={() => setOpenId(selected.id)} onOffer={() => setOfferFor(selected)}
      onAction={(action) => setConfirm({ c: selected, action })} />
  );
  const waiting = counts.awaiting;
  const more = !!list.data && list.data.total > all.length;

  return (
    <AppShell>
      <div className="lp-root mx-auto max-w-[1280px] px-4 pb-14 pt-5 sm:px-6 lg:px-8">
        <header className="mb-6 flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <h1 className="lp-serif text-[34px] leading-none text-[var(--lp-ink)]">Final approvals</h1>
            <p className="mt-2 max-w-[64ch] text-[14px] leading-relaxed text-[var(--lp-muted)]">
              Candidates who have finished their interviews. Read what the interviewers said, then send an offer, add them to the talent pool or reject. Admins, CEOs, COOs and directors decide here.
            </p>
          </div>
          <NotificationBell />
        </header>

        {list.isLoading ? <Skeleton rows={6} />
          : list.isError && !list.data ? <SectionError onRetry={() => void list.refetch()} error={list.error} />
          : all.length === 0 ? (
            <section className="rounded-[4px] border border-[var(--lp-line)] bg-[var(--lp-card)] px-6 py-12 text-center">
              <span aria-hidden className="mx-auto grid h-12 w-12 place-items-center rounded-[4px] border border-[var(--lp-line)] bg-[var(--lp-paper)] text-[var(--lp-green)]"><ShieldCheck className="h-6 w-6" /></span>
              <h2 className="lp-serif mt-4 text-[28px] leading-tight">Nothing to decide yet</h2>
              <p className="mx-auto mt-2 max-w-[48ch] text-[14px] leading-relaxed text-[var(--lp-muted)]">When a candidate finishes an interview they appear here, so the final decision is easy to find and review.</p>
            </section>
          ) : (
            <>
              <div role="group" aria-label="Approval status" className="mb-5 grid grid-cols-3 gap-px overflow-hidden rounded-[4px] border border-[var(--lp-line)] bg-[var(--lp-line)] sm:grid-cols-6">
                {TABS.map((t) => {
                  const on = activeTab === t.key; const hot = t.key === "awaiting" && counts.awaiting > 0;
                  return (
                    <button key={t.key} type="button" aria-pressed={on} title={t.hint} onClick={() => setTab(t.key)}
                      className={`lp-focus relative px-3 py-3 text-left transition-colors ${on ? "bg-[var(--lp-card)]" : "bg-[var(--lp-paper)] hover:bg-[var(--lp-card)]"}`}>
                      {on && <span aria-hidden className="absolute inset-x-0 top-0 h-[3px] bg-[var(--lp-green)]" />}
                      <span className={`lp-serif block text-[32px] leading-none ${hot ? "text-[var(--lp-green)]" : "text-[var(--lp-ink)]"}`}>{counts[t.key]}{more ? "+" : ""}</span>
                      <span className={`mt-1.5 block text-[13px] ${on ? "font-medium text-[var(--lp-ink)]" : "text-[var(--lp-muted)]"}`}>{t.label}</span>
                    </button>
                  );
                })}
              </div>

              <div className="mb-4 flex flex-wrap items-center gap-3">
                <div className="relative min-w-[200px] flex-1 sm:max-w-[320px]">
                  <Search aria-hidden className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--lp-muted)]" />
                  <input type="search" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search by name, email or job" placeholder="Search by name, email or job" className="lp-focus h-10 w-full rounded-[3px] border border-[var(--lp-line-strong)] bg-[var(--lp-card)] pl-9 pr-3 text-[14px] placeholder:text-[var(--lp-muted)]" />
                </div>
                {jobs.length > 1 && (
                  <select aria-label="Filter by job" value={job} onChange={(e) => setJob(e.target.value)} className="lp-focus h-10 max-w-[240px] rounded-[3px] border border-[var(--lp-line-strong)] bg-[var(--lp-card)] px-3 text-[14px]">
                    <option value={ALL_JOBS}>All jobs</option>
                    {jobs.map((j) => <option key={j} value={j}>{j}</option>)}
                  </select>
                )}
                {waiting > 0 && activeTab !== "awaiting" && <button type="button" onClick={() => setTab("awaiting")} className="lp-focus lp-link text-[13px] font-medium text-[var(--lp-green)]">{waiting} awaiting your decision</button>}
                {list.data && list.data.total > all.length && <p className="text-[12.5px] text-[var(--lp-muted)]">Showing the {all.length} most recent of {list.data.total}.</p>}
              </div>

              {list.isError && <p role="alert" className="mb-4 rounded-[4px] border border-[var(--lp-signal)] bg-[rgba(200,68,43,0.07)] px-4 py-2.5 text-[13px]">The list could not be refreshed, so it may be out of date. <button type="button" onClick={() => void list.refetch()} className="lp-focus lp-link font-medium underline">Try again</button></p>}

              <div className="grid gap-x-8 gap-y-5 lg:grid-cols-[minmax(300px,380px)_minmax(0,1fr)]">
                <section aria-label="Candidates" className="min-w-0">
                  {shown.length === 0 ? (
                    <div className="rounded-[4px] border border-[var(--lp-line)] bg-[var(--lp-card)] px-6 py-10 text-center">
                      <p className="text-[16px] font-medium">{activeTab === "awaiting" && !needle && job === ALL_JOBS ? "Nobody is waiting on you" : "Nobody matches"}</p>
                      <p className="mx-auto mt-1 max-w-[36ch] text-[14px] leading-relaxed text-[var(--lp-muted)]">{activeTab === "awaiting" && !needle && job === ALL_JOBS ? "Every interviewed candidate has been decided." : "Try another status, job or word."}</p>
                      {(needle || job !== ALL_JOBS || activeTab !== "all") && <button type="button" onClick={() => { setQ(""); setJob(ALL_JOBS); setTab("all"); }} className={`${btnOutline} mt-4`}>Show everyone</button>}
                    </div>
                  ) : (
                    <ul className="overflow-hidden rounded-[4px] border border-[var(--lp-line)] bg-[var(--lp-card)]">
                      {shown.map((c) => {
                        const on = c.id === selId && wide;
                        return (
                          <li key={c.id} className="border-b border-[var(--lp-line)] last:border-b-0">
                            <button type="button" onClick={() => setSelId(c.id)} aria-current={on ? "true" : undefined}
                              className={`lp-focus relative grid w-full grid-cols-[2.5rem_minmax(0,1fr)_auto] items-center gap-3 px-4 py-3.5 text-left transition-colors ${on ? "bg-[var(--lp-paper)]" : "hover:bg-[var(--lp-paper)]"}`}>
                              {on && <span aria-hidden className="absolute inset-y-0 left-0 w-[3px] bg-[var(--lp-green)]" />}
                              <Avatar name={c.name} size={40} />
                              <span className="min-w-0">
                                <span className="block truncate text-[15px] font-medium">{c.name}</span>
                                <span className="block truncate text-[13px] text-[var(--lp-muted)]">{c.jobTitle || "No job attached"}</span>
                                <span className="mt-1 flex flex-wrap items-center gap-x-3 text-[12.5px]"><StagePill status={c.status} />{isAwaiting(c) && c.lastInterviewAt && <span className="text-[var(--lp-muted)]">interviewed {ago(c.lastInterviewAt)}</span>}</span>
                              </span>
                              <span className="flex flex-col items-end gap-1">
                                {c.matchScore != null && <span className="lp-mono lp-tab text-[13px]" title="Job match">{c.matchScore}%</span>}
                                <ChevronRight aria-hidden className="h-4 w-4 text-[var(--lp-muted)]" />
                              </span>
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </section>

                {wide && (
                  <section aria-label="Candidate review" className="sticky top-4 flex h-[calc(100vh-2rem)] max-h-[900px] min-h-[420px] min-w-0 flex-col self-start overflow-hidden rounded-[4px] border border-[var(--lp-line)] bg-[var(--lp-paper)]">
                    {panel ?? <div className="grid flex-1 place-items-center px-6 py-16 text-center text-[14px] text-[var(--lp-muted)]">Choose a candidate to review.</div>}
                  </section>
                )}
              </div>
            </>
          )}
      </div>

      {!wide && (
        <Sheet open={!!selected} onOpenChange={(o) => { if (!o) setSelId(null); }}>
          <SheetContent side="right" className="lp-root flex w-full flex-col gap-0 border-l border-[var(--lp-line-strong)] bg-[var(--lp-paper)] p-0 text-[var(--lp-ink)] sm:max-w-[560px]">
            <SheetHeader className="sr-only"><SheetTitle>{selected?.name ?? "Candidate"}</SheetTitle><SheetDescription>Review and decide</SheetDescription></SheetHeader>
            {panel}
          </SheetContent>
        </Sheet>
      )}

      {offerFor && <OfferForm candidate={{ id: offerFor.id, name: offerFor.name, email: offerFor.email, status: all.find((x) => x.id === offerFor.id)?.status ?? offerFor.status, job: offerFor.jobTitle ? { title: offerFor.jobTitle } : null }} open={!!offerFor} onOpenChange={(o) => { if (!o) setOfferFor(null); }} />}
      <CandidateDetailDialog candidateId={openId} isOpen={!!openId} onClose={() => setOpenId(null)} />
      <BookingLinkDialog link={link} onClose={() => setLink(null)} />

      <AlertDialog open={!!confirm} onOpenChange={(o) => { if (!o && !act.isPending) setConfirm(null); }}>
        <AlertDialogContent className="lp-root rounded-[6px] border-[var(--lp-line-strong)] bg-[var(--lp-card)] text-[var(--lp-ink)]">
          <AlertDialogHeader>
            <AlertDialogTitle className="lp-serif text-[26px] font-normal leading-tight">{confirm && COPY[confirm.action].title}</AlertDialogTitle>
            <AlertDialogDescription className="text-[14px] leading-relaxed text-[var(--lp-muted)]">{confirm && COPY[confirm.action].text(confirm.c.name, mailNote(confirm.action))}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={act.isPending} className={btnOutline}>Cancel</AlertDialogCancel>
            <AlertDialogAction disabled={act.isPending} className={confirm?.action === "reject" ? btnDanger : btnPrimary}
              onClick={(e) => { e.preventDefault(); if (confirm) act.mutate({ id: confirm.c.id, name: confirm.c.name, action: confirm.action, sendEmail: confirm.action !== "reopen" }); }}>
              {act.isPending ? <Loader2 aria-hidden className="h-4 w-4 animate-spin" /> : <Check aria-hidden className="h-4 w-4" />}{confirm && COPY[confirm.action].verb}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </AppShell>
  );
}
