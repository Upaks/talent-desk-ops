import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { formatDistanceToNow } from "date-fns";
import { Search } from "lucide-react";
import type { Job } from "@/types";
import { jobContractIssues } from "@/lib/job-contract";
import { logger } from "@/lib/logger";
import JobViewModal from "./job-view-modal";
import EditJobModal from "./edit-job-modal";
import JobActionsMenu from "./job-actions-menu";
import { DeleteJobDialog, StatusPill, statusLabel } from "./jobs-ui";

const FILTERS = ["all", "active", "draft", "review", "closed"] as const;
type Filter = (typeof FILTERS)[number];

export default function JobPostingsTable({ onCreate, canCreate }: { onCreate?: () => void; canCreate?: boolean }) {
  const { data: jobs, isLoading, error, refetch } = useQuery<Job[], Error>({ queryKey: ["/api/jobs"] });
  const [filter, setFilter] = useState<Filter>("all");
  const [q, setQ] = useState("");
  const [viewId, setViewId] = useState<string | null>(null);
  const [editId, setEditId] = useState<string | null>(null);
  const [deleteId, setDeleteId] = useState<string | null>(null);

  // Check the data once, where it arrives. A mismatch goes to the developer log, never to the person using the page.
  const warned = useRef("");
  useEffect(() => {
    if (!jobs) return;
    const issues = jobs.flatMap((j) => jobContractIssues(j));
    const key = Array.from(new Set(issues)).sort().join("|");
    if (issues.length && key !== warned.current) { warned.current = key; logger.warn("Jobs response differs from the expected shape", { issues: Array.from(new Set(issues)).slice(0, 10) }); }
  }, [jobs]);

  const list = jobs ?? [];
  const counts = useMemo(() => {
    const c: Record<Filter, number> = { all: list.length, active: 0, draft: 0, review: 0, closed: 0 };
    for (const j of list) if (j.status in c) c[j.status as Filter] += 1;
    return c;
  }, [list]);
  const max = Math.max(1, ...list.map((j) => j.candidateCount ?? 0));
  const needle = q.trim().toLowerCase();
  const shown = list.filter((j) =>
    (filter === "all" || j.status === filter) &&
    (!needle || `${j.title} ${j.department ?? ""} ${j.employmentType ?? ""}`.toLowerCase().includes(needle)));

  // the open windows always read the latest copy of the job, so an edit shows up straight away
  const byId = (id: string | null) => (id ? list.find((j) => j.id === id) ?? null : null);
  const viewJob = byId(viewId), editJob = byId(editId), deleteJob = byId(deleteId);

  if (isLoading) {
    return (
      <div aria-busy="true" aria-label="Loading jobs" className="space-y-px overflow-hidden rounded-[4px] border border-[var(--lp-line)] bg-[var(--lp-line)]">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="flex items-center gap-4 bg-[var(--lp-card)] px-5 py-4">
            <div className="flex-1 space-y-2"><div className="h-4 w-56 animate-pulse rounded-[2px] bg-[rgba(22,20,15,0.08)] motion-reduce:animate-none" /><div className="h-3 w-32 animate-pulse rounded-[2px] bg-[rgba(22,20,15,0.06)] motion-reduce:animate-none" /></div>
            <div className="h-4 w-16 animate-pulse rounded-[2px] bg-[rgba(22,20,15,0.08)] motion-reduce:animate-none" />
          </div>
        ))}
      </div>
    );
  }

  if (error) {
    return (
      <div role="alert" className="rounded-[4px] border border-[var(--lp-line)] bg-[var(--lp-card)] px-5 py-8">
        <p className="text-[15px] text-[var(--lp-signal)]">The job list could not be loaded.</p>
        <p className="mt-1 text-[13px] text-[var(--lp-muted)]">{error.message}</p>
        <button type="button" onClick={() => void refetch()} className="lp-focus lp-link mt-3 text-[14px] font-medium text-[var(--lp-green)]">Try again</button>
      </div>
    );
  }

  if (list.length === 0) {
    return (
      <div className="rounded-[4px] border border-dashed border-[var(--lp-line-strong)] px-6 py-14 text-center">
        <p className="lp-serif text-[28px] leading-tight">No jobs yet</p>
        <p className="mx-auto mt-2 max-w-[44ch] text-[14px] leading-relaxed text-[var(--lp-muted)]">
          {canCreate ? "A hiring request becomes a job posting with a drafted description and an application link you can share." : "Job postings created by your team will show up here."}
        </p>
        {canCreate && <button type="button" onClick={onCreate} className="lp-focus mt-5 inline-flex h-11 items-center rounded-[3px] bg-[var(--lp-green)] px-5 text-[14px] font-medium text-[var(--lp-paper)] hover:bg-[#173d2f]">Start a hiring request</button>}
      </div>
    );
  }

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div role="group" aria-label="Filter by status" className="flex flex-wrap gap-1">
          {FILTERS.filter((f) => f === "all" || counts[f] > 0 || filter === f).map((f) => (
            <button
              key={f}
              type="button"
              aria-pressed={filter === f}
              onClick={() => setFilter(f)}
              className={`lp-focus inline-flex items-center gap-2 rounded-[3px] px-3 py-1.5 text-[13px] transition-colors ${filter === f ? "bg-[var(--lp-ink)] text-[var(--lp-paper)]" : "text-[var(--lp-ink-2)] hover:bg-[rgba(22,20,15,0.06)]"}`}
            >
              {f === "all" ? "All" : statusLabel(f)}
              <span className={`lp-mono lp-tab text-[12px] ${filter === f ? "text-[rgba(244,241,234,0.7)]" : "text-[var(--lp-muted)]"}`}>{counts[f]}</span>
            </button>
          ))}
        </div>
        <div className="relative w-full sm:w-72">
          <Search aria-hidden className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--lp-muted)]" />
          <input
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search title or department"
            aria-label="Search jobs"
            className="lp-focus h-10 w-full rounded-[3px] border border-[var(--lp-line-strong)] bg-[var(--lp-card)] pl-9 pr-3 text-[14px] text-[var(--lp-ink)] placeholder:text-[rgba(107,102,91,0.75)] focus:border-[var(--lp-green)]"
          />
        </div>
      </div>

      {shown.length === 0 ? (
        <div className="rounded-[4px] border border-[var(--lp-line)] bg-[var(--lp-card)] px-6 py-10 text-center text-[14px] text-[var(--lp-muted)]">
          No jobs match.{" "}
          <button type="button" onClick={() => { setFilter("all"); setQ(""); }} className="lp-focus lp-link font-medium text-[var(--lp-green)]">Clear filters</button>
        </div>
      ) : (
        <div className="overflow-hidden rounded-[4px] border border-[var(--lp-line)] bg-[var(--lp-card)]">
          <table className="w-full text-left">
            <caption className="sr-only">Job postings</caption>
            <thead>
              <tr className="border-b border-[var(--lp-line)] text-[12px] text-[var(--lp-muted)]">
                <th scope="col" className="px-5 py-3 font-normal">Job</th>
                <th scope="col" className="hidden px-3 py-3 font-normal md:table-cell">Status</th>
                <th scope="col" className="hidden w-[22%] px-3 py-3 font-normal sm:table-cell">Applicants</th>
                <th scope="col" className="hidden px-3 py-3 font-normal lg:table-cell">Posted</th>
                <th scope="col" className="w-14 px-3 py-3"><span className="sr-only">Actions</span></th>
              </tr>
            </thead>
            <tbody>
              {shown.map((job) => {
                const n = job.candidateCount ?? 0;
                return (
                  <tr key={job.id} onClick={() => setViewId(job.id)} className="cursor-pointer border-b border-[var(--lp-line)] transition-colors last:border-b-0 hover:bg-[var(--lp-paper)]">
                    <td className="min-w-0 px-5 py-3.5">
                      <button
                        type="button"
                        onClick={(e) => { e.stopPropagation(); setViewId(job.id); }}
                        className="lp-focus block max-w-full text-left"
                      >
                        <span className="block truncate text-[15px] font-medium text-[var(--lp-ink)]">{job.title}</span>
                      </button>
                      <span className="mt-0.5 block truncate text-[13px] text-[var(--lp-muted)]">
                        {[job.department, job.employmentType].filter(Boolean).join(" · ") || "No department"}
                        <span className="md:hidden"> · {statusLabel(job.status)}</span>
                      </span>
                    </td>
                    <td className="hidden px-3 py-3.5 md:table-cell"><StatusPill status={job.status} /></td>
                    <td className="hidden px-3 py-3.5 sm:table-cell">
                      <span className="flex items-center gap-2.5">
                        <span className="lp-mono lp-tab w-7 text-right text-[14px] text-[var(--lp-ink)]">{n}</span>
                        <span aria-hidden className="h-[5px] flex-1 rounded-full bg-[rgba(22,20,15,0.07)]"><span className="block h-full rounded-full bg-[var(--lp-green)]" style={{ width: `${(n / max) * 100}%` }} /></span>
                      </span>
                    </td>
                    <td className="hidden px-3 py-3.5 text-[13px] text-[var(--lp-muted)] lg:table-cell">
                      {job.postedAt ? formatDistanceToNow(new Date(job.postedAt), { addSuffix: true }) : "Not posted"}
                    </td>
                    <td className="px-3 py-2.5 text-right">
                      <JobActionsMenu job={job} onView={() => setViewId(job.id)} onEdit={() => setEditId(job.id)} onDelete={() => setDeleteId(job.id)} />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <p className="mt-3 text-[12px] text-[var(--lp-muted)]" aria-live="polite">Showing {shown.length} of {list.length} {list.length === 1 ? "job" : "jobs"}.</p>

      {viewJob && (
        <JobViewModal
          open
          job={viewJob}
          onOpenChange={(o) => { if (!o) setViewId(null); }}
          onClose={() => setViewId(null)}
          onEdit={() => { setViewId(null); setEditId(viewJob.id); }}
          onDelete={() => setDeleteId(viewJob.id)}
        />
      )}
      {editJob && <EditJobModal open job={editJob} onOpenChange={(o) => { if (!o) setEditId(null); }} />}
      <DeleteJobDialog job={deleteJob} open={!!deleteJob} onOpenChange={(o) => { if (!o) setDeleteId(null); }} onDeleted={() => setViewId((v) => (v === deleteId ? null : v))} />
    </>
  );
}
