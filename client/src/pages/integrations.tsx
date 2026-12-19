import { useMemo, useState } from "react";
import { AlertTriangle, CheckCircle2, Search, X } from "lucide-react";
import AppShell from "@/components/layout/app-shell";
import NotificationBell from "@/components/notifications/notification-bell";
import { Section, SectionError, Skeleton } from "@/components/dashboard/section";
import { useQuery } from "@tanstack/react-query";
import { ImportWizard, type ImportSource } from "@/components/integrations/import-wizard";
import { CATEGORIES, DEFS, defOf, type Def, type Key } from "@/components/integrations/catalog";
import { stateOf, useIntegrations, type State, type WorkerStatus } from "@/components/integrations/use-integrations";
import IntegrationRow from "@/components/integrations/integration-row";
import IntegrationSheet from "@/components/integrations/integration-sheet";
import { btnOutline } from "@/components/jobs/jobs-ui";

type StatusFilter = "all" | "connected" | "none" | "error";
const STATUS: { v: StatusFilter; label: string }[] = [{ v: "all", label: "Any status" }, { v: "connected", label: "Connected" }, { v: "none", label: "Not connected" }, { v: "error", label: "Needs attention" }];

/** Emails, Slack messages and workflow steps wait for the background helper; say so plainly if it has stopped. */
function WorkerNotice() {
  const { data } = useQuery<WorkerStatus>({ queryKey: ["/api/system/worker"], staleTime: 30_000 });
  if (!data || (data.alive && data.failedMessages === 0)) return null;
  const stuck = !data.alive && (data.waitingMessages > 0 || data.overdueWorkflowRuns > 0);
  return (
    <div role={stuck ? "alert" : "status"} className={`mb-5 flex gap-3 rounded-[4px] border px-4 py-3 text-[14px] leading-relaxed ${stuck ? "border-[var(--lp-signal)] bg-[rgba(200,68,43,0.07)]" : "border-[var(--lp-line-strong)] bg-[var(--lp-card)]"}`}>
      <AlertTriangle aria-hidden className={`mt-0.5 h-4 w-4 shrink-0 ${stuck ? "text-[var(--lp-signal)]" : "text-[var(--lp-amber)]"}`} />
      <p className="text-[var(--lp-ink)]">
        {!data.alive ? "The background helper is not running, so emails, Slack messages and workflow steps are waiting. " : ""}
        {data.waitingMessages > 0 && `${data.waitingMessages} message${data.waitingMessages === 1 ? " is" : "s are"} waiting. `}
        {data.failedMessages > 0 && `${data.failedMessages} message${data.failedMessages === 1 ? "" : "s"} failed to send. `}
        {data.overdueWorkflowRuns > 0 && `${data.overdueWorkflowRuns} workflow step${data.overdueWorkflowRuns === 1 ? " is" : "s are"} late.`}
      </p>
    </div>
  );
}

export default function Integrations() {
  const api = useIntegrations();
  const [q, setQ] = useState("");
  const [cat, setCat] = useState<"all" | string>("all");
  const [status, setStatus] = useState<StatusFilter>("all");
  const [open, setOpen] = useState<Key | null>(null);
  const [wizard, setWizard] = useState<ImportSource | null>(null);

  const visible = useMemo(() => DEFS.filter((d) => api.canManage || !d.adminOnly), [api.canManage]);
  const rows = visible.map((def) => ({ def, i: api.find(def), s: (def.provider ? stateOf(api.find(def)) : "none") as State }));
  const counts = { on: rows.filter((r) => r.s === "on").length, paused: rows.filter((r) => r.s === "paused").length, error: rows.filter((r) => r.s === "error").length, total: rows.filter((r) => r.def.provider).length };

  const needle = q.trim().toLowerCase();
  const match = (r: (typeof rows)[number]) =>
    (cat === "all" || r.def.category === cat) &&
    (!needle || `${r.def.name} ${r.def.blurb}`.toLowerCase().includes(needle)) &&
    (status === "all" || (status === "connected" ? r.s === "on" || r.s === "paused" : status === "error" ? r.s === "error" : r.s === "none"));
  const shown = rows.filter(match);
  const connectedRows = shown.filter((r) => r.s !== "none");
  const availableRows = shown.filter((r) => r.s === "none");
  const filtering = needle || cat !== "all" || status !== "all";
  const loading = api.list.isLoading;
  const nothingYet = !loading && !api.list.isError && counts.on + counts.paused + counts.error === 0;
  const clear = () => { setQ(""); setCat("all"); setStatus("all"); };
  const current = open ? rows.find((r) => r.def.key === open) : undefined;

  const group = (list: typeof rows, flat = false) => (flat || filtering || cat !== "all"
    ? [{ label: "", list }]
    : CATEGORIES.map((c) => ({ label: c.label, list: list.filter((r) => r.def.category === c.key) })).filter((g) => g.list.length));
  // called as a function, not used as a component: a component declared here would be a new type each render and remount every row
  const rowsOf = ({ list, flat }: { list: typeof rows; flat?: boolean }) => (
    <div className="space-y-6">
      {group(list, flat).map((g) => (
        <div key={g.label || "all"}>
          {g.label && <h3 className="mb-1.5 text-[13px] font-semibold text-[var(--lp-ink-2)]">{g.label}</h3>}
          <ul className="overflow-hidden rounded-[4px] border border-[var(--lp-line)] bg-[var(--lp-card)]">
            {g.list.map((r) => <IntegrationRow key={r.def.key} def={r.def} i={r.i} onOpen={() => setOpen(r.def.key)} />)}
          </ul>
        </div>
      ))}
    </div>
  );

  return (
    <AppShell>
      <div className="mx-auto w-full max-w-[1180px] px-4 pb-14 pt-5 sm:px-6 lg:px-8">
        <header className="mb-6 flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
          <div className="min-w-0">
            <h1 className="lp-serif text-[34px] leading-none text-[var(--lp-ink)]">Integrations</h1>
            <p className="mt-2 max-w-[62ch] text-[14px] leading-relaxed text-[var(--lp-muted)]">Connect the tools your team already uses for scheduling, email, alerts and bringing candidates in. Open any one to see exactly what it does and what it can access before you connect.</p>
          </div>
          <NotificationBell />
        </header>

        {api.notice && (
          <div role={api.notice.ok ? "status" : "alert"} className={`mb-5 flex items-start gap-3 rounded-[4px] border px-4 py-3 text-[14px] ${api.notice.ok ? "border-[var(--lp-green)] bg-[var(--lp-green-soft)]" : "border-[var(--lp-signal)] bg-[rgba(200,68,43,0.07)]"}`}>
            {api.notice.ok ? <CheckCircle2 aria-hidden className="mt-0.5 h-4 w-4 shrink-0 text-[var(--lp-green)]" /> : <AlertTriangle aria-hidden className="mt-0.5 h-4 w-4 shrink-0 text-[var(--lp-signal)]" />}
            <p className="flex-1 text-[var(--lp-ink)]">{api.notice.text}</p>
            <button type="button" onClick={api.dismissNotice} aria-label="Dismiss" className="lp-focus rounded-[2px] text-[var(--lp-muted)] hover:text-[var(--lp-ink)]"><X aria-hidden className="h-4 w-4" /></button>
          </div>
        )}
        {api.canManage && <WorkerNotice />}

        {!loading && !api.list.isError && (
          <p className="mb-4 text-[14px] text-[var(--lp-ink-2)]">
            <span className="font-medium text-[var(--lp-ink)]">{counts.on} of {counts.total}</span> connected
            {counts.paused > 0 && <> · {counts.paused} paused</>}
            {counts.error > 0 && <> · <span className="font-medium text-[var(--lp-signal)]">{counts.error} need{counts.error === 1 ? "s" : ""} attention</span></>}
            {!api.canManage && <span className="text-[var(--lp-muted)]"> · Workspace services such as Slack, AI and imports are managed by admins.</span>}
          </p>
        )}

        <div className="mb-6 flex flex-wrap items-center gap-x-3 gap-y-2">
          <div className="relative min-w-[200px] flex-1 sm:max-w-[320px]">
            <Search aria-hidden className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--lp-muted)]" />
            <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search integrations" aria-label="Search integrations" className="lp-focus h-10 w-full rounded-[3px] border border-[var(--lp-line-strong)] bg-[var(--lp-card)] pl-9 pr-3 text-[14px] text-[var(--lp-ink)] placeholder:text-[var(--lp-muted)]" />
          </div>
          <div role="group" aria-label="Category" className="flex flex-wrap gap-1.5">
            {[{ key: "all", label: "All" }, ...CATEGORIES.filter((c) => visible.some((d) => d.category === c.key))].map((c) => (
              <button key={c.key} type="button" aria-pressed={cat === c.key} onClick={() => setCat(c.key)}
                className={`lp-focus h-9 rounded-[3px] border px-3 text-[13px] font-medium transition-colors ${cat === c.key ? "border-[var(--lp-ink)] bg-[var(--lp-ink)] text-[var(--lp-paper)]" : "border-[var(--lp-line-strong)] bg-[var(--lp-card)] text-[var(--lp-ink-2)] hover:border-[var(--lp-ink)]"}`}>{c.label}</button>
            ))}
          </div>
          <label className="ml-auto flex items-center gap-2 text-[13px] text-[var(--lp-muted)]">
            <span className="sr-only sm:not-sr-only">Show</span>
            <select value={status} onChange={(e) => setStatus(e.target.value as StatusFilter)} className="lp-focus h-9 rounded-[3px] border border-[var(--lp-line-strong)] bg-[var(--lp-card)] px-2 text-[13px] text-[var(--lp-ink)]">
              {STATUS.map((s) => <option key={s.v} value={s.v}>{s.label}</option>)}
            </select>
          </label>
        </div>

        {loading ? <Skeleton rows={6} />
          : api.list.isError ? <SectionError onRetry={() => void api.list.refetch()} error={api.list.error} />
          : (
            <div className="space-y-9">
              {nothingYet && !filtering && (
                <section aria-label="Getting started" className="rounded-[4px] border border-[var(--lp-line)] bg-[var(--lp-card)] p-5">
                  <h2 className="lp-serif text-[26px] leading-tight text-[var(--lp-ink)]">Nothing is connected yet</h2>
                  <p className="mt-2 max-w-[60ch] text-[14px] leading-relaxed text-[var(--lp-muted)]">You can use HireOS without any of these. Most teams start by letting candidates book interviews and sending emails from their own address.</p>
                  <div className="mt-4 flex flex-wrap gap-2">
                    <button type="button" onClick={() => setOpen("google-calendar")} className={btnOutline}>Set up booking with Google Calendar</button>
                    <button type="button" onClick={() => setOpen("gmail")} className={btnOutline}>Send email from Gmail</button>
                  </div>
                </section>
              )}
              {connectedRows.length > 0 && <Section id="int-connected" title="Connected">{rowsOf({ list: connectedRows, flat: true })}</Section>}
              {availableRows.length > 0 && <Section id="int-available" title={connectedRows.length || nothingYet ? "Available to connect" : "Integrations"}>{rowsOf({ list: availableRows })}</Section>}
              {shown.length === 0 && (
                <div className="py-10 text-center">
                  <p className="text-[15px] text-[var(--lp-ink)]">No integrations match.</p>
                  <p className="mt-1 text-[14px] text-[var(--lp-muted)]">Try a different word, category or status.</p>
                  <button type="button" onClick={clear} className={`${btnOutline} mt-4`}>Clear filters</button>
                </div>
              )}
            </div>
          )}
      </div>

      <IntegrationSheet key={open ?? "none"} def={open ? defOf(open) as Def : null} i={current?.i} api={api} onClose={() => setOpen(null)} onImport={setWizard} />
      {wizard && <ImportWizard source={wizard} open onClose={() => setWizard(null)} />}
    </AppShell>
  );
}
