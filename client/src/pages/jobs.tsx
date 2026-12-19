import { useState } from "react";
import { Plus } from "lucide-react";
import AppShell from "@/components/layout/app-shell";
import NotificationBell from "@/components/notifications/notification-bell";
import JobPostingsTable from "@/components/jobs/job-postings-table";
import HiringIntakeForm from "@/components/jobs/hiring-intake-form";
import { useJobPermissions } from "@/components/jobs/jobs-ui";

export default function Jobs() {
  const [hiringFormOpen, setHiringFormOpen] = useState(false);
  const { canEdit } = useJobPermissions(null);

  return (
    <AppShell>
      <div className="mx-auto w-full max-w-[1180px] px-4 pb-14 pt-5 sm:px-6 lg:px-8">
        <header className="mb-6 flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
          <div className="min-w-0">
            <h1 className="lp-serif text-[34px] leading-none text-[var(--lp-ink)]">Job postings</h1>
            <p className="mt-2 max-w-[60ch] text-[14px] leading-relaxed text-[var(--lp-muted)]">Every role your team is hiring for, from first draft to closed. Open a job to read it, share its application link or see who applied.</p>
          </div>
          <div className="flex items-center gap-3">
            <NotificationBell />
            {canEdit && (
              <button
                type="button"
                onClick={() => setHiringFormOpen(true)}
                className="lp-focus inline-flex h-10 items-center gap-1.5 rounded-[3px] bg-[var(--lp-green)] px-4 text-[14px] font-medium text-[var(--lp-paper)] transition-colors hover:bg-[#173d2f]"
              >
                <Plus aria-hidden className="h-4 w-4" />New hiring request
              </button>
            )}
          </div>
        </header>

        <JobPostingsTable canCreate={canEdit} onCreate={() => setHiringFormOpen(true)} />
      </div>

      <HiringIntakeForm open={hiringFormOpen} onOpenChange={setHiringFormOpen} />
    </AppShell>
  );
}
