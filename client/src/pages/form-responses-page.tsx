import { useEffect, useState } from "react";
import { Link, useRoute } from "wouter";
import { useQuery, keepPreviousData } from "@tanstack/react-query";
import { format } from "date-fns";
import { ArrowLeft, ChevronLeft, ChevronRight, Download, Loader2, Pencil, Search, X } from "lucide-react";
import AppShell from "@/components/layout/app-shell";
import NotificationBell from "@/components/notifications/notification-bell";
import { apiJson } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { Avatar, StagePill } from "@/components/candidates/candidate-ui";
import { btnOutline, btnPrimary } from "@/components/jobs/jobs-ui";
import type { FormTemplate } from "@/components/forms/form-types";

/** One application made with this form (the server sends one flat row per person). */
interface FormResponse { id: string; name: string; email: string; status: string; jobTitle: string; createdAt: string }
interface Page { items: FormResponse[]; total: number }

const PAGE = 50;
const day = (s: string) => { try { return format(new Date(s), "d MMM yyyy"); } catch { return s; } };

function exportToCsv(responses: FormResponse[], file: string) {
  const headers = ["Name", "Email", "Job", "Submitted", "Status"];
  const rows = responses.map((r) => [r.name, r.email, r.jobTitle, day(r.createdAt), r.status]);
  // a cell that starts like a formula would run when the file is opened in a spreadsheet: make it plain text
  const safe = (c: unknown) => { const t = String(c ?? ""); return /^[\s=+\-@|]/.test(t) ? "'" + t : t; };
  const csv = [headers.join(","), ...rows.map((r) => r.map((c) => `"${safe(c).replace(/"/g, '""')}"`).join(","))].join("\n");
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8;" }));
  const a = document.createElement("a");
  a.href = url; a.download = `${file}.csv`; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export default function FormResponsesPage() {
  const [, params] = useRoute("/forms/:id/responses");
  const formId = params?.id ?? null;
  const { toast } = useToast();
  const [search, setSearch] = useState("");
  const [term, setTerm] = useState("");
  const [page, setPage] = useState(0);
  const [exporting, setExporting] = useState(false);
  useEffect(() => { const t = setTimeout(() => { setTerm(search.trim()); setPage(0); }, 300); return () => clearTimeout(t); }, [search]);

  const { data: form, isError: formError } = useQuery<FormTemplate>({ queryKey: [`/api/form-templates/${formId}`], enabled: !!formId });
  const url = `/api/form-templates/${formId}/responses?limit=${PAGE}&offset=${page * PAGE}${term ? `&q=${encodeURIComponent(term)}` : ""}`;
  const { data, isLoading, isError, isFetching, refetch } = useQuery<Page>({ queryKey: [url], enabled: !!formId, placeholderData: keepPreviousData, staleTime: 0 });
  const rows = data?.items ?? [];
  const total = data?.total ?? 0;
  const pages = Math.max(1, Math.ceil(total / PAGE));
  useEffect(() => { if (data && page > 0 && page >= pages) setPage(pages - 1); }, [data, page, pages]);

  // the file holds everything that matches the search, not only the page on screen (capped at 5,000 rows)
  async function exportAll() {
    setExporting(true);
    try {
      const all: FormResponse[] = [];
      for (let off = 0; off < 5000; off += 200) {
        const r = await apiJson<Page>("GET", `/api/form-templates/${formId}/responses?limit=200&offset=${off}${term ? `&q=${encodeURIComponent(term)}` : ""}`);
        all.push(...r.items);
        if (all.length >= r.total || r.items.length === 0) break;
      }
      exportToCsv(all, `responses-${(form?.name ?? "form").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "form"}`);
      if (all.length < total) toast({ title: "Only the first 5,000 responses were exported", description: "Use the search to export the rest in parts." });
    } catch { toast({ title: "The export failed", description: "Please try again.", variant: "destructive" }); }
    finally { setExporting(false); }
  }

  if (!formId) return <AppShell><div className="px-6 py-20 text-center"><h1 className="lp-serif text-[34px]">This link is not valid.</h1><Link href="/forms" className={`${btnPrimary} mt-5`}>Back to forms</Link></div></AppShell>;

  return (
    <AppShell>
      <div className="mx-auto w-full max-w-[1180px] px-4 pb-14 pt-5 sm:px-6 lg:px-8">
        <nav aria-label="Breadcrumb" className="mb-4">
          <Link href="/forms" className="lp-focus lp-link inline-flex items-center gap-1.5 text-[13px] text-[var(--lp-muted)] hover:text-[var(--lp-ink)]"><ArrowLeft aria-hidden className="h-3.5 w-3.5" />All forms</Link>
        </nav>
        <header className="mb-6 flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
          <div className="min-w-0">
            <h1 className="lp-serif text-[34px] leading-none text-[var(--lp-ink)]">Responses</h1>
            <p className="mt-2 max-w-[62ch] text-[14px] leading-relaxed text-[var(--lp-muted)]">
              {formError ? "This form could not be found." : <>People who applied through <span className="font-medium text-[var(--lp-ink)]">{form?.name ?? "this form"}</span>. Open someone under Candidates to move them through hiring.</>}
            </p>
          </div>
          <div className="flex items-center gap-3">
            <NotificationBell />
            <Link href={`/forms/${formId}/edit`} className={`${btnOutline} !h-10`}><Pencil aria-hidden className="h-4 w-4" />Edit form</Link>
            <button type="button" onClick={exportAll} disabled={total === 0 || exporting} className={`${btnOutline} !h-10`}>
              {exporting ? <><Loader2 aria-hidden className="h-4 w-4 animate-spin" />Preparing…</> : <><Download aria-hidden className="h-4 w-4" />Download CSV</>}
            </button>
          </div>
        </header>

        <div className="mb-3 flex flex-wrap items-center justify-between gap-3 border-b border-[var(--lp-line)] pb-3">
          <p className="lp-tab text-[14px] text-[var(--lp-ink-2)]" role="status" aria-live="polite">
            {isLoading ? "Loading…" : <><span className="lp-serif text-[26px] leading-none text-[var(--lp-ink)]">{total}</span> <span className="ml-1">{total === 1 ? "person" : "people"}{term ? " match your search" : " applied"}</span>{isFetching && <Loader2 aria-hidden className="ml-2 inline h-3.5 w-3.5 animate-spin text-[var(--lp-muted)]" />}</>}
          </p>
          <div className="relative w-full sm:w-72">
            <Search aria-hidden className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--lp-muted)]" />
            <input type="search" value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Search responses" placeholder="Search name, email or job"
              className="lp-focus h-10 w-full rounded-[3px] border border-[var(--lp-line-strong)] bg-[var(--lp-card)] pl-9 pr-9 text-[14px] placeholder:text-[rgba(107,102,91,0.75)] focus-visible:border-[var(--lp-green)]" />
            {search && <button type="button" onClick={() => setSearch("")} aria-label="Clear search" className="lp-focus absolute right-1.5 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-[3px] text-[var(--lp-muted)] hover:text-[var(--lp-ink)]"><X aria-hidden className="h-4 w-4" /></button>}
          </div>
        </div>

        {isLoading ? (
          <div role="status" aria-label="Loading responses" className="divide-y divide-[var(--lp-line)] border-b border-[var(--lp-line)]">
            {[0, 1, 2, 3, 4].map((i) => <div key={i} className="flex items-center gap-3 py-4"><div className="h-9 w-9 animate-pulse rounded-full bg-[var(--lp-paper-2)]" /><div className="space-y-2"><div className="h-3.5 w-40 animate-pulse rounded bg-[var(--lp-paper-2)]" /><div className="h-3 w-56 animate-pulse rounded bg-[var(--lp-paper-2)]" /></div></div>)}
          </div>
        ) : isError ? (
          <div role="alert" className="border-b border-[var(--lp-line)] py-14 text-center">
            <p className="text-[15px] font-medium">The responses could not be loaded.</p>
            <button type="button" onClick={() => refetch()} className={`${btnPrimary} mt-4`}>Try again</button>
          </div>
        ) : rows.length === 0 ? (
          <div className="border-b border-[var(--lp-line)] py-16 text-center">
            {term ? <>
              <p className="text-[15px] font-medium">No one matches “{term}”.</p>
              <button type="button" onClick={() => setSearch("")} className="lp-focus lp-link mt-2 text-[14px] font-medium text-[var(--lp-green)]">Clear the search</button>
            </> : <>
              <h2 className="lp-serif text-[32px] leading-tight">No one has applied yet</h2>
              <p className="mx-auto mt-2 max-w-[46ch] text-[14px] leading-relaxed text-[var(--lp-muted)]">Applications arrive through the application link of a job that uses this form. Open the form and choose Share to copy it.</p>
              <Link href={`/forms/${formId}/edit`} className={`${btnPrimary} mt-5`}>Open the form</Link>
            </>}
          </div>
        ) : (
          <>
            <div className="lp-mono hidden grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_8rem_11rem] gap-4 px-1 pb-2 text-[11px] text-[var(--lp-muted)] md:grid">
              <span>Applicant</span><span>Job</span><span>Applied</span><span>Stage</span>
            </div>
            <ul className={`divide-y divide-[var(--lp-line)] border-y border-[var(--lp-line)] transition-opacity ${isFetching ? "opacity-70" : ""}`}>
              {rows.map((r) => (
                <li key={r.id} className="grid grid-cols-1 items-center gap-x-4 gap-y-1.5 px-1 py-3.5 md:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_8rem_11rem]">
                  <div className="flex min-w-0 items-center gap-3">
                    <Avatar name={r.name} size={36} />
                    <div className="min-w-0"><p className="truncate text-[14px] font-medium">{r.name}</p><p className="truncate text-[13px] text-[var(--lp-muted)]">{r.email}</p></div>
                  </div>
                  <p className="truncate text-[14px] text-[var(--lp-ink-2)]"><span className="sr-only">Job: </span>{r.jobTitle}</p>
                  <p className="lp-tab text-[13px] text-[var(--lp-muted)]"><span className="sr-only">Applied: </span>{day(r.createdAt)}</p>
                  <div><StagePill status={r.status} /></div>
                </li>
              ))}
            </ul>
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
              <Link href="/candidates" className="lp-focus lp-link text-[14px] font-medium text-[var(--lp-green)]">Go to Candidates</Link>
              {total > PAGE && (
                <div className="flex items-center gap-3">
                  <button type="button" className={btnOutline} disabled={page === 0} onClick={() => setPage(page - 1)}><ChevronLeft aria-hidden className="h-4 w-4" />Previous</button>
                  <span className="lp-tab text-[13px] text-[var(--lp-muted)]">Page {page + 1} of {pages}</span>
                  <button type="button" className={btnOutline} disabled={page + 1 >= pages} onClick={() => setPage(page + 1)}>Next<ChevronRight aria-hidden className="h-4 w-4" /></button>
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </AppShell>
  );
}
