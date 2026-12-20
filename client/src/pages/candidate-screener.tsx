import { useEffect, useState } from "react";
import { useSearch } from "wouter";
import { useQuery, keepPreviousData } from "@tanstack/react-query";
import { ArrowLeft, ArrowRight, LayoutGrid, List, Plus, RotateCcw, Search } from "lucide-react";
import type { Candidate, Job } from "@/types";
import AppShell from "@/components/layout/app-shell";
import NotificationBell from "@/components/notifications/notification-bell";
import CandidateCard from "@/components/candidates/candidate-card";
import CandidateListItem from "@/components/candidates/candidate-list-item";
import CandidateDetailDialog from "@/components/candidates/candidate-detail-dialog";
import AddCandidateForm from "@/components/candidates/AddCandidateForm";
import { useActionHost } from "@/components/candidates/action-dialogs";
import { statusOptions, canEditCandidates } from "@/lib/candidate-status";
import { useAuth } from "@/hooks/use-auth";
import { field } from "@/components/jobs/jobs-ui";
import "@/components/candidates/candidate-ui";

const SCREENING_STATUSES = statusOptions().filter((s) => !["interview_1_completed", "interview_2_completed", "talent_pool", "offer_sent", "offer_accepted", "rejected"].includes(s.value));
const select = `${field} lp-focus !h-10 !text-[14px] pr-8`;

export default function CandidateScreener() {
  const { user } = useAuth();
  const [jobFilter, setJobFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [search, setSearch] = useState(""); // what is sent to the server, after a short pause in typing
  const [page, setPage] = useState(1);
  const [perPage, setPerPage] = useState(12);
  const [viewMode, setViewMode] = useState<"card" | "list">("list");
  const [showAdd, setShowAdd] = useState(false);
  // a notification can open a candidate directly: /candidates?open=<id>
  const [viewId, setViewId] = useState<string | null>(() => { const v = new URLSearchParams(window.location.search).get("open"); return v && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v) ? v : null; });
  // opened from a notification while this page is already showing
  const search0 = useSearch();
  useEffect(() => { const v = new URLSearchParams(search0).get("open"); if (v && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v)) setViewId(v); }, [search0]);
  const closeView = () => { setViewId(null); const p = new URLSearchParams(window.location.search); if (p.has("open")) { p.delete("open"); const s = p.toString(); window.history.replaceState(window.history.state, "", `${window.location.pathname}${s ? "?" + s : ""}${window.location.hash}`); } };
  const { start, host } = useActionHost();

  useEffect(() => { const t = setTimeout(() => setSearch(searchQuery.trim()), 300); return () => clearTimeout(t); }, [searchQuery]);
  useEffect(() => { setPage(1); }, [jobFilter, statusFilter, search, perPage]);

  const { data: jobs } = useQuery<Job[]>({ queryKey: ["/api/jobs"] });

  const params = new URLSearchParams({ limit: String(perPage), offset: String((page - 1) * perPage) });
  if (statusFilter === "all") params.set("stage", "screening"); else params.set("status", statusFilter);
  if (jobFilter !== "all") params.set("jobId", jobFilter);
  if (search) params.set("q", search);
  const { data, isLoading, isError, refetch } = useQuery<{ items: Candidate[]; total: number }>({ queryKey: [`/api/candidates?${params}`], placeholderData: keepPreviousData });
  const items = data?.items ?? [];
  const total = data?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / perPage));
  useEffect(() => { if (data && page > totalPages) setPage(totalPages); }, [data, page, totalPages]);

  const filtered = jobFilter !== "all" || statusFilter !== "all" || searchQuery !== "";
  const reset = () => { setJobFilter("all"); setStatusFilter("all"); setSearchQuery(""); setPage(1); };
  const canAdd = canEditCandidates(user?.role);

  return (
    <AppShell>
      <div className="mx-auto w-full max-w-[1280px] px-4 pb-14 pt-5 sm:px-6 lg:px-8">
        <header className="mb-6 flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
          <div className="min-w-0">
            <h1 className="lp-serif text-[34px] leading-none text-[var(--lp-ink)]">Candidates</h1>
            <p className="mt-2 max-w-[62ch] text-[14px] leading-relaxed text-[var(--lp-muted)]">
              People still being screened or interviewed.{data ? <> <span className="lp-tab font-medium text-[var(--lp-ink-2)]">{total}</span> {total === 1 ? "matches" : "match"} the current filters.</> : null}
            </p>
          </div>
          <div className="flex items-center gap-3">
            <NotificationBell />
            {canAdd && (
              <button type="button" onClick={() => setShowAdd(true)} className="lp-focus inline-flex h-10 items-center gap-1.5 rounded-[3px] bg-[var(--lp-green)] px-4 text-[14px] font-medium text-[var(--lp-paper)] transition-colors hover:bg-[#173d2f]">
                <Plus aria-hidden className="h-4 w-4" />Add candidate
              </button>
            )}
          </div>
        </header>
        <AddCandidateForm open={showAdd} onOpenChange={setShowAdd} />

        <div className="mb-4 grid gap-3 md:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_minmax(0,1fr)_auto]">
          <div className="relative">
            <Search aria-hidden className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--lp-muted)]" />
            <input
              type="search" value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)} maxLength={100}
              placeholder="Search by name or email" aria-label="Search candidates"
              className="lp-focus h-10 w-full rounded-[3px] border border-[var(--lp-line-strong)] bg-[var(--lp-card)] pl-9 pr-3 text-[14px] text-[var(--lp-ink)] placeholder:text-[rgba(107,102,91,0.75)] focus:border-[var(--lp-green)]"
            />
          </div>
          <select aria-label="Job" value={jobFilter} onChange={(e) => setJobFilter(e.target.value)} className={select}>
            <option value="all">All jobs</option>
            {(Array.isArray(jobs) ? jobs : []).map((j) => <option key={j.id} value={j.id}>{j.title}</option>)}
          </select>
          <select aria-label="Stage" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className={select}>
            <option value="all">All screening stages</option>
            {SCREENING_STATUSES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
          </select>
          <div role="group" aria-label="Layout" className="flex rounded-[3px] border border-[var(--lp-line-strong)] bg-[var(--lp-card)] p-0.5">
            {([["list", List, "List"], ["card", LayoutGrid, "Cards"]] as const).map(([v, Icon, label]) => (
              <button key={v} type="button" aria-pressed={viewMode === v} onClick={() => setViewMode(v)}
                className={`lp-focus inline-flex h-8 items-center gap-1.5 rounded-[2px] px-3 text-[13px] transition-colors ${viewMode === v ? "bg-[var(--lp-ink)] text-[var(--lp-paper)]" : "text-[var(--lp-muted)] hover:text-[var(--lp-ink)]"}`}>
                <Icon aria-hidden className="h-4 w-4" />{label}
              </button>
            ))}
          </div>
        </div>
        {filtered && (
          <p className="mb-3 text-[13px] text-[var(--lp-muted)]">
            Filters are on. <button type="button" onClick={reset} className="lp-focus lp-link inline-flex items-center gap-1 font-medium text-[var(--lp-green)]"><RotateCcw aria-hidden className="h-3.5 w-3.5" />Clear filters</button>
          </p>
        )}

        {isLoading && !data ? (
          <div aria-busy="true" aria-label="Loading candidates" className="space-y-px overflow-hidden rounded-[4px] border border-[var(--lp-line)] bg-[var(--lp-line)]">
            {[0, 1, 2, 3, 4].map((i) => (
              <div key={i} className="flex items-center gap-3 bg-[var(--lp-card)] px-5 py-3.5">
                <div className="h-9 w-9 animate-pulse rounded-full bg-[rgba(22,20,15,0.08)] motion-reduce:animate-none" />
                <div className="flex-1 space-y-2"><div className="h-4 w-48 animate-pulse rounded-[2px] bg-[rgba(22,20,15,0.08)] motion-reduce:animate-none" /><div className="h-3 w-36 animate-pulse rounded-[2px] bg-[rgba(22,20,15,0.06)] motion-reduce:animate-none" /></div>
              </div>
            ))}
          </div>
        ) : isError ? (
          <div role="alert" className="rounded-[4px] border border-[var(--lp-line)] bg-[var(--lp-card)] px-5 py-8">
            <p className="text-[15px] text-[var(--lp-signal)]">Candidates could not be loaded.</p>
            <button type="button" onClick={() => void refetch()} className="lp-focus lp-link mt-2 text-[14px] font-medium text-[var(--lp-green)]">Try again</button>
          </div>
        ) : items.length === 0 ? (
          <div className="rounded-[4px] border border-dashed border-[var(--lp-line-strong)] px-6 py-14 text-center">
            <p className="lp-serif text-[28px] leading-tight">{filtered ? "No one matches" : "No candidates yet"}</p>
            <p className="mx-auto mt-2 max-w-[46ch] text-[14px] leading-relaxed text-[var(--lp-muted)]">
              {filtered ? "Try a different job, stage or search." : "Candidates appear here when they apply through a job's application link, or when you add them yourself."}
            </p>
            {filtered && <button type="button" onClick={reset} className="lp-focus mt-5 inline-flex h-10 items-center gap-2 rounded-[3px] border border-[var(--lp-line-strong)] bg-[var(--lp-card)] px-4 text-[14px] font-medium hover:border-[var(--lp-ink)]"><RotateCcw aria-hidden className="h-4 w-4" />Clear filters</button>}
          </div>
        ) : (
          <>
            {viewMode === "card" ? (
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
                {items.map((c) => <CandidateCard key={c.id} candidate={c} onView={setViewId} onAction={start} />)}
              </div>
            ) : (
              <div className="overflow-hidden rounded-[4px] border border-[var(--lp-line)] bg-[var(--lp-card)]">
                <table className="w-full text-left">
                  <caption className="sr-only">Candidates</caption>
                  <thead>
                    <tr className="border-b border-[var(--lp-line)] text-[12px] text-[var(--lp-muted)]">
                      <th scope="col" className="px-5 py-3 font-normal">Candidate</th>
                      <th scope="col" className="hidden px-3 py-3 font-normal lg:table-cell">Job</th>
                      <th scope="col" className="hidden px-3 py-3 font-normal md:table-cell">Stage</th>
                      <th scope="col" className="hidden px-3 py-3 font-normal xl:table-cell">Job match</th>
                      <th scope="col" className="hidden px-3 py-3 font-normal sm:table-cell">Applied</th>
                      <th scope="col" className="w-14 px-3 py-3"><span className="sr-only">Actions</span></th>
                    </tr>
                  </thead>
                  <tbody>{items.map((c) => <CandidateListItem key={c.id} candidate={c} onView={setViewId} onAction={start} />)}</tbody>
                </table>
              </div>
            )}

            <div className="mt-5 flex flex-col items-center justify-between gap-4 sm:flex-row">
              <p className="text-[13px] text-[var(--lp-muted)]" aria-live="polite">
                Showing <span className="lp-tab font-medium text-[var(--lp-ink-2)]">{(page - 1) * perPage + 1}</span> to <span className="lp-tab font-medium text-[var(--lp-ink-2)]">{Math.min(total, page * perPage)}</span> of <span className="lp-tab font-medium text-[var(--lp-ink-2)]">{total}</span>
              </p>
              <div className="flex items-center gap-4">
                <label className="flex items-center gap-2 text-[13px] text-[var(--lp-muted)]">Per page
                  <select value={perPage} onChange={(e) => setPerPage(parseInt(e.target.value))} className={`${field} lp-focus !h-9 !w-[72px] !px-2 !text-[13px]`}>
                    {[6, 12, 24, 48].map((n) => <option key={n} value={n}>{n}</option>)}
                  </select>
                </label>
                <div className="flex items-center gap-1">
                  <button type="button" onClick={() => setPage(Math.max(1, page - 1))} disabled={page <= 1} aria-label="Previous page" className="lp-focus inline-flex h-9 w-9 items-center justify-center rounded-[3px] border border-[var(--lp-line-strong)] bg-[var(--lp-card)] disabled:opacity-40"><ArrowLeft aria-hidden className="h-4 w-4" /></button>
                  <span className="lp-tab px-2 text-[13px] text-[var(--lp-ink-2)]">Page {page} of {totalPages}</span>
                  <button type="button" onClick={() => setPage(Math.min(totalPages, page + 1))} disabled={page >= totalPages} aria-label="Next page" className="lp-focus inline-flex h-9 w-9 items-center justify-center rounded-[3px] border border-[var(--lp-line-strong)] bg-[var(--lp-card)] disabled:opacity-40"><ArrowRight aria-hidden className="h-4 w-4" /></button>
                </div>
              </div>
            </div>
          </>
        )}
      </div>

      {viewId && <CandidateDetailDialog candidateId={viewId} isOpen onClose={closeView} />}
      {host}
    </AppShell>
  );
}
