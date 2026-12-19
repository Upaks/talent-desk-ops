import { type ReactNode, useEffect, useRef } from "react";
import { useAuth } from "@/hooks/use-auth";
import { UserRoles } from "@shared/schema";
import { Link, useLocation } from "wouter";
import {
  LayoutDashboard, FileText, Users, Calendar, BarChart3, CheckCircle, Settings, LogOut, FileEdit, Plug, Bell, Zap, X,
} from "lucide-react";
import AccountSwitcher from "./account-switcher";
import "@fontsource/geist-sans/400.css";
import "@fontsource/geist-sans/500.css";
import "@fontsource/geist-sans/600.css";
import "@fontsource/geist-mono/400.css";
import "@fontsource/geist-mono/500.css";
import "@fontsource/instrument-serif/400.css";
import "@fontsource/instrument-serif/400-italic.css";
import "@/components/landing/landing.css";

interface SidebarProps {
  mobileMenuOpen?: boolean;
  onCloseMobileMenu?: () => void;
}

type UserRoleValue = typeof UserRoles[keyof typeof UserRoles];
interface NavItem { title: string; icon: ReactNode; href: string; roles: UserRoleValue[] }

const EVERYONE: UserRoleValue[] = [UserRoles.HIRING_MANAGER, UserRoles.PROJECT_MANAGER, UserRoles.COO, UserRoles.CEO, UserRoles.DIRECTOR, UserRoles.ADMIN];
const ic = "h-[17px] w-[17px] shrink-0";

// Day-to-day hiring work
const workItems: NavItem[] = [
  { title: "Dashboard", icon: <LayoutDashboard className={ic} />, href: "/dashboard", roles: EVERYONE },
  { title: "Job postings", icon: <FileText className={ic} />, href: "/jobs", roles: EVERYONE },
  { title: "Candidates", icon: <Users className={ic} />, href: "/candidates", roles: EVERYONE },
  { title: "Interviews", icon: <Calendar className={ic} />, href: "/interviews", roles: EVERYONE },
  { title: "Forms", icon: <FileEdit className={ic} />, href: "/forms", roles: EVERYONE },
];
// Insight and automation
const toolItems: NavItem[] = [
  { title: "Analytics", icon: <BarChart3 className={ic} />, href: "/analytics", roles: [UserRoles.PROJECT_MANAGER, UserRoles.COO, UserRoles.CEO, UserRoles.DIRECTOR, UserRoles.ADMIN] },
  { title: "Integrations", icon: <Plug className={ic} />, href: "/integrations", roles: EVERYONE },
  { title: "Workflows", icon: <Zap className={ic} />, href: "/workflows", roles: EVERYONE },
  { title: "Notifications", icon: <Bell className={ic} />, href: "/notifications", roles: EVERYONE },
];
const execItems: NavItem[] = [
  { title: "Final approvals", icon: <CheckCircle className={ic} />, href: "/reviews", roles: [UserRoles.COO, UserRoles.CEO, UserRoles.DIRECTOR, UserRoles.ADMIN] },
];
const adminItems: NavItem[] = [
  { title: "System settings", icon: <Settings className={ic} />, href: "/settings", roles: [UserRoles.COO, UserRoles.CEO, UserRoles.ADMIN] },
];

const ROLE_LABEL: Record<string, string> = {
  [UserRoles.HIRING_MANAGER]: "Hiring manager",
  [UserRoles.PROJECT_MANAGER]: "Project manager",
  [UserRoles.COO]: "Chief operating officer",
  [UserRoles.CEO]: "Chief executive officer",
  [UserRoles.DIRECTOR]: "Director",
  [UserRoles.ADMIN]: "Administrator",
};

export default function Sidebar({ mobileMenuOpen, onCloseMobileMenu }: SidebarProps) {
  const [location] = useLocation();
  const { user, logoutMutation } = useAuth();
  const closeRef = useRef<HTMLButtonElement>(null);
  // the phone drawer: Escape closes it, focus moves into it, and the page behind does not scroll
  useEffect(() => {
    if (!mobileMenuOpen) return;
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onCloseMobileMenu?.(); };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [mobileMenuOpen, onCloseMobileMenu]);
  if (!user) return null;

  const allowed = (items: NavItem[]) => items.filter((i) => i.roles.includes(user.role as UserRoleValue));
  const isActive = (href: string) => location === href || location.startsWith(href + "/");
  const initials = user.fullName.split(" ").filter(Boolean).slice(0, 2).map((n) => n[0]).join("").toUpperCase();

  const link = (item: NavItem) => {
    const active = isActive(item.href);
    return (
      <li key={item.href}>
        <Link
          href={item.href}
          onClick={() => onCloseMobileMenu?.()}
          aria-current={active ? "page" : undefined}
          className={`lp-focus relative flex items-center gap-3 rounded-[3px] px-3 py-[9px] text-[14px] transition-colors ${
            active ? "bg-[var(--lp-card)] font-medium text-[var(--lp-ink)] shadow-[inset_0_0_0_1px_var(--lp-line)]" : "text-[var(--lp-muted)] hover:bg-[rgba(22,20,15,0.05)] hover:text-[var(--lp-ink)]"
          }`}
        >
          {active && <span aria-hidden className="absolute left-0 top-2 bottom-2 w-[3px] rounded-full bg-[var(--lp-green)]" />}
          <span className={active ? "text-[var(--lp-green)]" : ""}>{item.icon}</span>
          {item.title}
        </Link>
      </li>
    );
  };

  const group = (items: NavItem[], label?: string) =>
    items.length > 0 && (
      <div className="mt-5 first:mt-0">
        {label && <p className="mb-1.5 px-3 text-[12px] text-[var(--lp-muted)]">{label}</p>}
        <ul className="space-y-0.5">{items.map(link)}</ul>
      </div>
    );

  const classes = `lp-root flex w-[248px] flex-col border-r border-[var(--lp-line)] bg-[var(--lp-paper-2)] ${
    mobileMenuOpen ? "fixed inset-y-0 left-0 z-40 shadow-[8px_0_30px_rgba(22,20,15,0.18)] md:hidden" : "hidden md:flex md:flex-shrink-0"
  }`;

  return (
    <>
      {mobileMenuOpen && <div className="fixed inset-0 z-30 bg-[rgba(22,20,15,0.4)] md:hidden" onClick={onCloseMobileMenu} aria-hidden />}
      <aside className={classes} aria-label="Main" {...(mobileMenuOpen ? { role: "dialog", "aria-modal": true } : {})}>
        <div className="flex items-center justify-between px-5 pb-4 pt-6">
          <Link href="/dashboard" className="lp-focus inline-flex items-baseline gap-2" aria-label="HireOS dashboard">
            <span aria-hidden className="relative top-[1px] inline-block h-[12px] w-[12px] bg-[var(--lp-green)]" />
            <span className="lp-serif text-[26px] leading-none">HireOS</span>
          </Link>
          {mobileMenuOpen && (
            <button type="button" ref={closeRef} onClick={onCloseMobileMenu} aria-label="Close menu" className="lp-focus rounded-[3px] p-1.5 text-[var(--lp-muted)] hover:text-[var(--lp-ink)] md:hidden">
              <X className="h-5 w-5" />
            </button>
          )}
        </div>

        <div className="px-3 pb-3">
          <AccountSwitcher />
        </div>

        <nav className="min-h-0 flex-1 overflow-y-auto px-3 pb-4" aria-label="Sections">
          {group(allowed(workItems))}
          {group(allowed(toolItems), "Insight and automation")}
          {group(allowed(execItems), "Executive")}
          {group(allowed(adminItems), "Admin")}
        </nav>

        <div className="border-t border-[var(--lp-line)] px-4 py-4">
          <div className="flex items-center gap-3">
            <div aria-hidden className="lp-mono flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[var(--lp-green)] text-[12px] text-[var(--lp-paper)]">{initials}</div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-[13px] font-medium text-[var(--lp-ink)]">{user.fullName}</p>
              <p className="truncate text-[12px] text-[var(--lp-muted)]">{ROLE_LABEL[user.role] ?? "Administrator"}</p>
            </div>
            <button
              type="button"
              onClick={() => logoutMutation.mutate()}
              aria-label="Sign out"
              className="lp-focus rounded-[3px] p-2 text-[var(--lp-muted)] transition-colors hover:bg-[rgba(22,20,15,0.06)] hover:text-[var(--lp-ink)]"
            >
              <LogOut className="h-[17px] w-[17px]" />
            </button>
          </div>
        </div>
      </aside>
    </>
  );
}
