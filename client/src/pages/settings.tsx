import { useEffect, useMemo } from "react";
import { Link, useSearch } from "wouter";
import { ArrowUpRight, Bell, Building2, History, Mail, Plug, ShieldCheck, User, Users } from "lucide-react";
import AppShell from "@/components/layout/app-shell";
import NotificationBell from "@/components/notifications/notification-bell";
import { useAuth } from "@/hooks/use-auth";
import ProfileSection from "@/components/settings/profile-section";
import SecuritySection from "@/components/settings/security-section";
import TeamSection from "@/components/settings/team-section";
import EmailTemplates from "@/components/settings/email-templates";
import WorkspaceSection from "@/components/settings/workspace-section";
import ActivitySection from "@/components/settings/activity-section";
import "@/components/jobs/jobs-ui"; // loads the HireOS fonts and design tokens

type Section = "profile" | "security" | "team" | "emails" | "activity" | "workspace";
interface Item { key: Section; label: string; icon: React.ReactNode; workspace?: boolean }
const ic = "h-4 w-4";
const ITEMS: Item[] = [
  { key: "profile", label: "Profile", icon: <User aria-hidden className={ic} /> },
  { key: "security", label: "Security", icon: <ShieldCheck aria-hidden className={ic} /> },
  { key: "workspace", label: "Workspace", icon: <Building2 aria-hidden className={ic} />, workspace: true },
  { key: "team", label: "Team and access", icon: <Users aria-hidden className={ic} />, workspace: true },
  { key: "emails", label: "Email wording", icon: <Mail aria-hidden className={ic} />, workspace: true },
  { key: "activity", label: "Activity", icon: <History aria-hidden className={ic} />, workspace: true },
];
/** Settings that live on their own page. Linked, not copied, so there is one place to change each. */
const ELSEWHERE = [
  { href: "/integrations", label: "Connections and booking hours", hint: "Gmail, Google Calendar, Slack, your working hours and meeting link", icon: <Plug aria-hidden className={ic} /> },
  { href: "/notifications", label: "Notifications", hint: "What happened in your workspace", icon: <Bell aria-hidden className={ic} /> },
];

export default function Settings() {
  const { user } = useAuth();
  const search = useSearch();
  // Workspace settings stay with Admin, CEO and COO exactly as before (the server and the database enforce this too). Personal settings are for everyone.
  const manages = user?.role === "admin" || user?.role === "ceo" || user?.role === "coo";
  const visible = useMemo(() => ITEMS.filter((i) => !i.workspace || manages), [manages]);
  const wanted = new URLSearchParams(search).get("s");
  const active: Section = visible.find((i) => i.key === wanted)?.key ?? "profile";
  useEffect(() => { const t = document.title; document.title = `${visible.find((i) => i.key === active)?.label ?? "Settings"} · Settings · HireOS`; return () => { document.title = t; }; }, [active, visible]);

  const hrefOf = (k: Section) => (k === "profile" ? "/settings" : `/settings?s=${k}`);
  const personal = visible.filter((i) => !i.workspace), workspace = visible.filter((i) => i.workspace);
  const btn = (i: Item) => {
    const on = i.key === active;
    return (
      <li key={i.key} className="shrink-0 lg:shrink">
        <Link href={hrefOf(i.key)} replace aria-current={on ? "page" : undefined}
          className={`lp-focus relative flex w-full items-center gap-2.5 rounded-[3px] px-3 py-2 text-left text-[14px] transition-colors ${on ? "bg-[var(--lp-card)] font-medium text-[var(--lp-ink)] shadow-[inset_0_0_0_1px_var(--lp-line)]" : "text-[var(--lp-muted)] hover:bg-[rgba(22,20,15,0.05)] hover:text-[var(--lp-ink)]"}`}>
          <span className={on ? "text-[var(--lp-green)]" : ""}>{i.icon}</span><span className="whitespace-nowrap">{i.label}</span>
        </Link>
      </li>
    );
  };

  return (
    <AppShell>
      <div className="lp-root mx-auto max-w-[1180px] px-4 pb-14 pt-5 sm:px-6 lg:px-8">
        <header className="mb-8 flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <h1 className="lp-serif text-[34px] leading-none text-[var(--lp-ink)]">Settings</h1>
            <p className="mt-2 max-w-[62ch] text-[14px] leading-relaxed text-[var(--lp-muted)]">{manages ? "Your own details, and how your workspace is run." : "Your own details and how you sign in."}</p>
          </div>
          <NotificationBell />
        </header>

        <div className="grid gap-8 lg:grid-cols-[220px_minmax(0,1fr)] lg:gap-12">
          <nav aria-label="Settings" className="lg:sticky lg:top-5 lg:self-start">
            <p className="mb-1.5 hidden px-3 text-[12px] text-[var(--lp-muted)] lg:block">Personal</p>
            <div className="-mx-1 flex gap-1 overflow-x-auto px-1 pb-1 lg:mx-0 lg:block lg:overflow-visible lg:px-0 lg:pb-0">
              <ul aria-label="Personal settings" className="flex gap-1 lg:block lg:space-y-0.5">{personal.map(btn)}</ul>
              {workspace.length > 0 && <p aria-hidden className="mb-1.5 mt-5 hidden px-3 text-[12px] text-[var(--lp-muted)] lg:block">Workspace</p>}
              {workspace.length > 0 && <ul aria-label="Workspace settings" className="flex gap-1 lg:block lg:space-y-0.5">{workspace.map(btn)}</ul>}
            </div>
            <div className="mt-6 hidden border-t border-[var(--lp-line)] pt-5 lg:block">
              <p className="mb-1.5 px-3 text-[12px] text-[var(--lp-muted)]">Set up elsewhere</p>
              <ul className="space-y-0.5">
                {ELSEWHERE.map((e) => (
                  <li key={e.href}><Link href={e.href} className="lp-focus group flex items-start gap-2.5 rounded-[3px] px-3 py-2 text-[14px] text-[var(--lp-muted)] transition-colors hover:bg-[rgba(22,20,15,0.05)] hover:text-[var(--lp-ink)]">
                    <span className="mt-0.5">{e.icon}</span><span className="min-w-0 flex-1"><span className="flex items-center gap-1">{e.label}<ArrowUpRight aria-hidden className="h-3.5 w-3.5 opacity-0 transition-opacity group-hover:opacity-100" /></span><span className="mt-0.5 block text-[12px] leading-snug">{e.hint}</span></span>
                  </Link></li>
                ))}
              </ul>
            </div>
          </nav>

          <div className="min-w-0">
            {active === "profile" && <ProfileSection />}
            {active === "security" && <SecuritySection />}
            {active === "workspace" && <WorkspaceSection />}
            {active === "team" && <TeamSection />}
            {active === "emails" && <EmailTemplates />}
            {active === "activity" && <ActivitySection />}
            <div className="mt-10 border-t border-[var(--lp-line)] pt-5 lg:hidden">
              <p className="mb-2 text-[12px] text-[var(--lp-muted)]">Set up elsewhere</p>
              <ul className="space-y-1">{ELSEWHERE.map((e) => <li key={e.href}><Link href={e.href} className="lp-focus lp-link inline-flex items-center gap-1.5 text-[14px]">{e.label}<ArrowUpRight aria-hidden className="h-3.5 w-3.5" /></Link></li>)}</ul>
            </div>
          </div>
        </div>
      </div>
    </AppShell>
  );
}
