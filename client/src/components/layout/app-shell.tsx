import { ReactNode } from "react";
import { useLocation } from "wouter";
import Sidebar from "./sidebar";
import MobileHeader from "./mobile-header";

interface AppShellProps {
  children: ReactNode;
  hideSidebar?: boolean;
}

export default function AppShell({ children, hideSidebar }: AppShellProps) {
  const [location] = useLocation();
  
  // Hide sidebar for workflow builder and form builder (full-width pages)
  const shouldHideSidebar = hideSidebar 
    || location.includes("/workflows/new") 
    || (location.includes("/workflows/") && location.includes("/edit"))
    || location === "/forms/new"
    || (location.includes("/forms/") && location.includes("/edit"));

  return (
    <div className="lp-root flex h-screen overflow-hidden">
      {!shouldHideSidebar && <Sidebar />}
      
      <div className="flex flex-col flex-1 overflow-hidden">
        {!shouldHideSidebar && <MobileHeader title="HireOS" />}
        
        <main className="flex-1 overflow-y-auto bg-[var(--lp-paper)]">
          {children}
        </main>
      </div>
    </div>
  );
}
