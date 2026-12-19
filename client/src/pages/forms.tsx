import { useMemo, useState } from "react";
import { Link, useLocation } from "wouter";
import { useMutation } from "@tanstack/react-query";
import { formatDistanceToNowStrict } from "date-fns";
import { ClipboardList, Copy, Eye, Loader2, MoreHorizontal, Pencil, Plus, Search, Share2, Star, Trash2, X } from "lucide-react";
import AppShell from "@/components/layout/app-shell";
import NotificationBell from "@/components/notifications/notification-bell";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { AlertDialog, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { useToast } from "@/hooks/use-toast";
import { apiJson, queryClient } from "@/lib/queryClient";
import { ApiError } from "@/lib/api";
import { btnDanger, btnPrimary, btnQuiet, footerCls } from "@/components/jobs/jobs-ui";
import { pagesOf, questionCount, type FormTemplate } from "@/components/forms/form-types";
import { useFormPermissions, useFormUsage, useForms } from "@/components/forms/use-forms";
import NewFormDialog from "@/components/forms/new-form-dialog";
import PreviewDialog from "@/components/forms/preview-dialog";
import ShareDialog from "@/components/forms/share-dialog";

type View = "all" | "live" | "idle";
const item = "gap-2.5 rounded-[3px] px-2.5 py-2 text-[14px] text-[var(--lp-ink)] focus:bg-[rgba(22,20,15,0.06)] focus:text-[var(--lp-ink)]";
const icon = "h-4 w-4 text-[var(--lp-muted)]";
const defer = (fn: () => void) => { setTimeout(fn, 0); };
const when = (s?: string) => { try { return s ? `${formatDistanceToNowStrict(new Date(s))} ago` : null; } catch { return null; } };
const errMsg = (e: unknown) => (e instanceof ApiError || e instanceof Error ? e.message : "Something went wrong");

export default function Forms() {
  const [, setLocation] = useLocation();
  const { toast } = useToast();
  const { canEdit, canDelete } = useFormPermissions();
  const { forms, isLoading, isError, refetch } = useForms();
  const { usage, jobsFailed } = useFormUsage(forms);

  const [q, setQ] = useState("");
  const [view, setView] = useState<View>("all");
  const [creating, setCreating] = useState<null | "standard" | "minimal">(null);
  const [previewing, setPreviewing] = useState<FormTemplate | null>(null);
  const [sharing, setSharing] = useState<FormTemplate | null>(null);
  const [deleting, setDeleting] = useState<FormTemplate | null>(null);
  const [defaulting, setDefaulting] = useState<FormTemplate | null>(null);

  const refresh = () => queryClient.invalidateQueries({ queryKey: ["/api/form-templates"] });
  const duplicate = useMutation({
    mutationFn: (id: string) => apiJson<FormTemplate>("POST", `/api/form-templates/${id}/duplicate`),
    onSuccess: (f) => { refresh(); toast({ title: "Form duplicated", description: "You are now editing the copy." }); setLocation(`/forms/${f.id}/edit`); },
    onError: (e) => toast({ title: "The form was not duplicated", description: errMsg(e), variant: "destructive" }),
  });
  const makeDefault = useMutation({
    mutationFn: (id: string) => apiJson("PATCH", `/api/form-templates/${id}`, { isDefault: true }),
    onSuccess: () => { refresh(); setDefaulting(null); toast({ title: "Default form changed" }); },
    onError: (e) => toast({ title: "The default form was not changed", description: errMsg(e), variant: "destructive" }),
  });
  const remove = useMutation({
    mutationFn: (id: string) => apiJson("DELETE", `/api/form-templates/${id}`),
    onSuccess: () => { refresh(); queryClient.invalidateQueries({ queryKey: ["/api/jobs"] }); setDeleting(null); toast({ title: "Form deleted" }); },
    onError: (e) => toast({ title: "The form was not deleted", description: errMsg(e), variant: "destructive" }),
  });

  const live = (f: FormTemplate) => (usage.get(f.id)?.live.length ?? 0) > 0;
  const counts = useMemo(() => ({ all: forms.length, live: forms.filter(live).length, idle: forms.filter((f) => !live(f)).length }), [forms, usage]); // eslint-disable-line react-hooks/exhaustive-deps
  const list = useMemo(() => {
    const term = q.trim().toLowerCase();
    return [...forms]
      .filter((f) => (view === "live" ? live(f) : view === "idle" ? !live(f) : true))
      .filter((f) => !term || `${f.name} ${f.description ?? ""}`.toLowerCase().includes(term))
      .sort((a, b) => (a.updatedAt && b.updatedAt ? b.updatedAt.localeCompare(a.updatedAt) : 0));
  }, [forms, q, view, usage]); // eslint-disable-line react-hooks/exhaustive-deps

  const tabs: { value: View; label: string }[] = [{ value: "all", label: "All forms" }, { value: "live", label: "Live" }, { value: "idle", label: "Not live" }];
  const filtering = q.trim() !== "" || view !== "all";

  return (
    <AppShell>
      <div className="mx-auto w-full max-w-[1180px] px-4 pb-14 pt-5 sm:px-6 lg:px-8">
        <header className="mb-6 flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
          <div className="min-w-0">
            <h1 className="lp-serif text-[34px] leading-none text-[var(--lp-ink)]">Forms</h1>
            <p className="mt-2 max-w-[62ch] text-[14px] leading-relaxed text-[var(--lp-muted)]">The application forms your jobs use. Build one here, try it as an applicant would, then pick it on a job to put it to work.</p>
          </div>
          <div className="flex items-center gap-3">
            <NotificationBell />
            {canEdit && <button type="button" onClick={() => setCreating("standard")} className="lp-focus inline-flex h-10 items-center gap-1.5 rounded-[3px] bg-[var(--lp-green)] px-4 text-[14px] font-medium text-[var(--lp-paper)] transition-colors hover:bg-[#173d2f]"><Plus aria-hidden className="h-4 w-4" />New form</button>}
          </div>
        </header>

        {isLoading ? (
          <div role="status" aria-label="Loading forms" className="divide-y divide-[var(--lp-line)] border-y border-[var(--lp-line)]">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="grid grid-cols-[1fr_auto] items-center gap-6 py-5 sm:grid-cols-[minmax(0,1fr)_14rem_2.25rem]"><div className="space-y-2"><div className="h-4 w-56 animate-pulse rounded bg-[var(--lp-paper-2)]" /><div className="h-3 w-80 max-w-full animate-pulse rounded bg-[var(--lp-paper-2)]" /></div><div className="hidden h-3 w-32 animate-pulse rounded bg-[var(--lp-paper-2)] sm:block" /><div className="h-8 w-8 animate-pulse rounded bg-[var(--lp-paper-2)]" /></div>
            ))}
          </div>
        ) : isError ? (
          <div role="alert" className="border-y border-[var(--lp-line)] py-14 text-center">
            <p className="text-[15px] font-medium">The forms could not be loaded.</p>
            <p className="mt-1 text-[14px] text-[var(--lp-muted)]">Check your connection and try again.</p>
            <button type="button" onClick={() => refetch()} className={`${btnPrimary} mt-4`}>Try again</button>
          </div>
        ) : forms.length === 0 ? (
          <section className="border-y border-[var(--lp-line)] py-14 sm:py-20">
            <div className="mx-auto max-w-[520px] text-center">
              <h2 className="lp-serif text-[40px] leading-[1.05]">Build your first form</h2>
              <p className="mx-auto mt-3 max-w-[44ch] text-[15px] leading-relaxed text-[var(--lp-muted)]">Choose the questions applicants answer, see it exactly as they will, and use it on any job. No other tool needed.</p>
              {canEdit ? (
                <div className="mt-7 flex flex-wrap justify-center gap-3">
                  <button type="button" onClick={() => setCreating("standard")} className={btnPrimary}><Plus aria-hidden className="h-4 w-4" />Standard application</button>
                  <button type="button" onClick={() => setCreating("minimal")} className="lp-focus inline-flex h-11 items-center rounded-[3px] border border-[var(--lp-line-strong)] px-5 text-[14px] font-medium transition-colors hover:border-[var(--lp-ink)]">Name and email only</button>
                </div>
              ) : <p className="mt-6 text-[14px] text-[var(--lp-muted)]">Ask a project manager or above to create the first form.</p>}
            </div>
          </section>
        ) : (
          <>
            <div className="mb-3 flex flex-wrap items-center justify-between gap-3 border-b border-[var(--lp-line)] pb-3">
              <nav aria-label="Show forms" className="flex gap-1">
                {tabs.map((t) => (
                  <button key={t.value} type="button" aria-current={view === t.value ? "page" : undefined} onClick={() => setView(t.value)}
                    className={`lp-focus h-9 rounded-[3px] px-3 text-[14px] font-medium transition-colors ${view === t.value ? "bg-[var(--lp-green)] text-[var(--lp-paper)]" : "text-[var(--lp-ink-2)] hover:bg-[rgba(22,20,15,0.06)]"}`}>
                    {t.label}<span className={`lp-tab ml-1.5 text-[13px] font-normal ${view === t.value ? "text-[rgba(244,241,234,0.75)]" : "text-[var(--lp-muted)]"}`}>{counts[t.value]}</span>
                  </button>
                ))}
              </nav>
              <div className="relative w-full sm:w-72">
                <Search aria-hidden className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--lp-muted)]" />
                <input type="search" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search forms" placeholder="Search by name or description"
                  className="lp-focus h-10 w-full rounded-[3px] border border-[var(--lp-line-strong)] bg-[var(--lp-card)] pl-9 pr-9 text-[14px] placeholder:text-[rgba(107,102,91,0.75)] focus-visible:border-[var(--lp-green)]" />
                {q && <button type="button" onClick={() => setQ("")} aria-label="Clear search" className="lp-focus absolute right-1.5 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-[3px] text-[var(--lp-muted)] hover:text-[var(--lp-ink)]"><X aria-hidden className="h-4 w-4" /></button>}
              </div>
            </div>
            {jobsFailed && <p role="status" className="mb-3 text-[13px] text-[var(--lp-amber)]">Could not check which jobs use these forms, so the Live status may be missing.</p>}

            {list.length === 0 ? (
              <div className="border-b border-[var(--lp-line)] py-14 text-center" role="status">
                <p className="text-[15px] font-medium">{filtering ? "No forms match." : "No forms."}</p>
                <p className="mt-1 text-[14px] text-[var(--lp-muted)]">{q.trim() ? `Nothing is called or described like “${q.trim()}”.` : "Try another view."}</p>
                {filtering && <button type="button" onClick={() => { setQ(""); setView("all"); }} className={`${btnQuiet} mt-3`}>Show all forms</button>}
              </div>
            ) : (
              <ul className="divide-y divide-[var(--lp-line)] border-b border-[var(--lp-line)]">
                {list.map((f) => {
                  const u = usage.get(f.id) ?? { jobs: [], live: [] };
                  const n = questionCount(Array.isArray(f.fields) ? f.fields : []);
                  const pages = pagesOf(Array.isArray(f.fields) ? f.fields : []).length;
                  const edited = when(f.updatedAt);
                  return (
                    <li key={f.id} className="relative grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-2 py-4 transition-colors hover:bg-[rgba(22,20,15,0.025)] sm:grid-cols-[minmax(0,1fr)_15rem_2.25rem] sm:gap-x-6">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                          <Link href={`/forms/${f.id}/edit`} className="lp-focus truncate text-[16px] font-medium text-[var(--lp-ink)] after:absolute after:inset-0 after:content-['']">{f.name}</Link>
                          {f.isDefault && <span className="lp-mono rounded-[2px] bg-[var(--lp-green-soft)] px-1.5 py-0.5 text-[11px] text-[var(--lp-green)]">Default</span>}
                        </div>
                        {f.description && <p className="mt-0.5 line-clamp-1 text-[14px] text-[var(--lp-muted)]">{f.description}</p>}
                        <p className="lp-tab mt-1 text-[13px] text-[var(--lp-muted)]">
                          {n} {n === 1 ? "question" : "questions"}{pages > 1 ? ` on ${pages} pages` : ""}{edited ? `, edited ${edited}` : ""}
                        </p>
                      </div>
                      <div className="order-3 col-span-2 min-w-0 sm:order-none sm:col-span-1">
                        {u.live.length > 0 ? (
                          <p className="flex items-center gap-2 text-[13px] text-[var(--lp-ink-2)]"><span aria-hidden className="h-[7px] w-[7px] shrink-0 rounded-full bg-[var(--lp-green)]" /><span className="font-medium">Live</span> on {u.live.length} {u.live.length === 1 ? "job" : "jobs"}</p>
                        ) : (
                          <p className="flex items-center gap-2 text-[13px] text-[var(--lp-muted)]"><span aria-hidden className="h-[7px] w-[7px] shrink-0 rounded-full bg-[var(--lp-muted)]" />{u.jobs.length > 0 ? `On ${u.jobs.length} ${u.jobs.length === 1 ? "job" : "jobs"}, none active` : "No job uses it yet"}</p>
                        )}
                        {u.live.length > 0 && <p className="mt-0.5 truncate pl-[15px] text-[12px] text-[var(--lp-muted)]">{u.live.slice(0, 2).map((j) => j.title).join(", ")}{u.live.length > 2 ? ` and ${u.live.length - 2} more` : ""}</p>}
                      </div>
                      <RowMenu form={f} canEdit={canEdit} canDelete={canDelete && !f.isDefault} busy={duplicate.isPending}
                        onPreview={() => setPreviewing(f)} onShare={() => setSharing(f)} onDuplicate={() => duplicate.mutate(f.id)} onDefault={() => setDefaulting(f)} onDelete={() => setDeleting(f)} />
                    </li>
                  );
                })}
              </ul>
            )}
          </>
        )}
      </div>

      <NewFormDialog open={creating !== null} onOpenChange={(o) => { if (!o) setCreating(null); }} forms={forms} initialStart={creating ?? "standard"} />
      {previewing && <PreviewDialog open onOpenChange={(o) => { if (!o) setPreviewing(null); }} name={previewing.name} description={previewing.description ?? ""} fields={previewing.fields} settings={previewing.settings} />}
      {sharing && <ShareDialog open onOpenChange={(o) => { if (!o) setSharing(null); }} form={sharing} jobs={usage.get(sharing.id)?.jobs ?? []} />}

      <AlertDialog open={!!defaulting} onOpenChange={(o) => { if (!o && !makeDefault.isPending) setDefaulting(null); }}>
        <AlertDialogContent className="lp-root w-[calc(100vw-1.5rem)] gap-0 rounded-[6px] border-[var(--lp-line-strong)] bg-[var(--lp-paper)] p-0 text-[var(--lp-ink)] sm:max-w-[480px] sm:rounded-[6px]">
          <AlertDialogHeader className="space-y-3 px-6 pb-5 pt-6 text-left">
            <AlertDialogTitle className="lp-serif text-[30px] font-normal leading-tight tracking-normal">Make this the default form?</AlertDialogTitle>
            <AlertDialogDescription className="text-[14px] leading-relaxed text-[var(--lp-ink-2)]">
              Jobs that have not chosen a form will use <span className="font-medium text-[var(--lp-ink)]">{defaulting?.name}</span> from now on, including jobs that are already taking applications. The current default stays as an ordinary form.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className={`${footerCls} space-x-0`}>
            <button type="button" className={btnQuiet} disabled={makeDefault.isPending} onClick={() => setDefaulting(null)}>Cancel</button>
            <button type="button" className={btnPrimary} disabled={makeDefault.isPending} onClick={() => defaulting && makeDefault.mutate(defaulting.id)}>
              {makeDefault.isPending ? <><Loader2 aria-hidden className="h-4 w-4 animate-spin" />Saving…</> : "Make default"}
            </button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={!!deleting} onOpenChange={(o) => { if (!o && !remove.isPending) setDeleting(null); }}>
        <AlertDialogContent className="lp-root w-[calc(100vw-1.5rem)] gap-0 rounded-[6px] border-[var(--lp-line-strong)] bg-[var(--lp-paper)] p-0 text-[var(--lp-ink)] sm:max-w-[480px] sm:rounded-[6px]">
          <AlertDialogHeader className="space-y-3 px-6 pb-5 pt-6 text-left">
            <AlertDialogTitle className="lp-serif text-[30px] font-normal leading-tight tracking-normal">Delete this form?</AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div className="space-y-2 text-[14px] leading-relaxed [&>p]:text-[var(--lp-ink-2)]">
                <p><span className="font-medium text-[var(--lp-ink)]">{deleting?.name}</span> will be removed from your forms.</p>
                {(usage.get(deleting?.id ?? "")?.jobs.length ?? 0) > 0 && <p>{usage.get(deleting!.id)!.jobs.length} {usage.get(deleting!.id)!.jobs.length === 1 ? "job uses" : "jobs use"} it. They switch to the default form straight away, and applicants will see those questions instead.</p>}
                <p>People who already applied stay in Candidates. <span className="text-[var(--lp-muted)]">This cannot be undone from the app.</span></p>
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className={`${footerCls} space-x-0`}>
            <button type="button" className={btnQuiet} disabled={remove.isPending} onClick={() => setDeleting(null)}>Keep form</button>
            <button type="button" className={btnDanger} disabled={remove.isPending} onClick={() => deleting && remove.mutate(deleting.id)}>
              {remove.isPending ? <><Loader2 aria-hidden className="h-4 w-4 animate-spin" />Deleting…</> : "Delete form"}
            </button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </AppShell>
  );
}

function RowMenu({ form: f, canEdit, canDelete, busy, onPreview, onShare, onDuplicate, onDefault, onDelete }: {
  form: FormTemplate; canEdit: boolean; canDelete: boolean; busy: boolean;
  onPreview: () => void; onShare: () => void; onDuplicate: () => void; onDefault: () => void; onDelete: () => void;
}) {
  const [, setLocation] = useLocation();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button type="button" aria-label={`Actions for ${f.name}`}
          className="lp-focus relative z-10 inline-flex h-9 w-9 items-center justify-center rounded-[3px] text-[var(--lp-muted)] transition-colors hover:bg-[rgba(22,20,15,0.07)] hover:text-[var(--lp-ink)] data-[state=open]:bg-[rgba(22,20,15,0.07)] data-[state=open]:text-[var(--lp-ink)]">
          <MoreHorizontal aria-hidden className="h-5 w-5" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="lp-root w-56 rounded-[4px] border-[var(--lp-line-strong)] bg-[var(--lp-card)] p-1 shadow-[0_12px_32px_rgba(22,20,15,0.18)]">
        <DropdownMenuItem className={item} onSelect={() => setLocation(`/forms/${f.id}/edit`)}><Pencil aria-hidden className={icon} />{canEdit ? "Edit questions" : "Open form"}</DropdownMenuItem>
        <DropdownMenuItem className={item} onSelect={() => defer(onPreview)}><Eye aria-hidden className={icon} />Preview as applicant</DropdownMenuItem>
        <DropdownMenuItem className={item} onSelect={() => setLocation(`/forms/${f.id}/responses`)}><ClipboardList aria-hidden className={icon} />See who applied</DropdownMenuItem>
        <DropdownMenuItem className={item} onSelect={() => defer(onShare)}><Share2 aria-hidden className={icon} />Share</DropdownMenuItem>
        {canEdit && (
          <>
            <DropdownMenuSeparator className="bg-[var(--lp-line)]" />
            <DropdownMenuItem className={item} disabled={busy} onSelect={onDuplicate}><Copy aria-hidden className={icon} />Duplicate</DropdownMenuItem>
            {!f.isDefault && <DropdownMenuItem className={item} onSelect={() => defer(onDefault)}><Star aria-hidden className={icon} />Make default</DropdownMenuItem>}
          </>
        )}
        {canDelete && (
          <>
            <DropdownMenuSeparator className="bg-[var(--lp-line)]" />
            <DropdownMenuItem className={`${item} text-[var(--lp-signal)] focus:text-[var(--lp-signal)]`} onSelect={() => defer(onDelete)}><Trash2 aria-hidden className="h-4 w-4" />Delete</DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
