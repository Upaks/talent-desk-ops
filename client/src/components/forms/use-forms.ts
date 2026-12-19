import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/hooks/use-auth";
import type { Job } from "@/types";
import { liveJobs, type FormTemplate } from "./form-types";

export function useForms() {
  const q = useQuery<FormTemplate[]>({ queryKey: ["/api/form-templates"] });
  return { ...q, forms: Array.isArray(q.data) ? q.data : [] };
}

/** Who may do what. The server enforces all of it; the screens only avoid offering what would be refused. */
export function useFormPermissions() {
  const role = useAuth().user?.role ?? "";
  return {
    canEdit: ["admin", "ceo", "coo", "director", "projectManager"].includes(role),
    canEditLive: ["admin", "ceo", "coo", "director"].includes(role), // changing the questions of a form an active job uses
    canDelete: ["admin", "ceo", "coo"].includes(role),
  };
}

type UsedJob = Pick<Job, "id" | "title" | "status" | "formTemplateId">;

/** For every form: the jobs that use it, and which of those are taking applications right now. */
export function useFormUsage(forms: FormTemplate[]) {
  const q = useQuery<UsedJob[]>({ queryKey: ["/api/jobs"] });
  const jobs = Array.isArray(q.data) ? q.data : [];
  const usage = useMemo(() => {
    const known = new Set(forms.map((f) => f.id));
    const map = new Map<string, { jobs: UsedJob[]; live: UsedJob[] }>();
    for (const f of forms) {
      // a job that chose no form, or a form that no longer exists, uses the workspace default
      const used = jobs.filter((j) => j.formTemplateId === f.id || (f.isDefault && (!j.formTemplateId || !known.has(j.formTemplateId))));
      map.set(f.id, { jobs: used, live: liveJobs(used) });
    }
    return map;
  }, [forms, jobs]);
  return { usage, jobsLoading: q.isLoading, jobsFailed: q.isError };
}
