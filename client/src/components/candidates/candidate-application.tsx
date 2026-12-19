import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import type { Candidate } from "@/types";
import { isLayout, type FormField } from "@/components/forms/form-types";
import { useForms } from "@/components/forms/use-forms";

type Answer = string | number | boolean | string[] | null | undefined;
const https = (u: string) => (/^https:\/\//i.test(u) ? u : null);
const same = (a: unknown, b?: string | null) => !!b && typeof a === "string" && a.trim().toLowerCase() === b.trim().toLowerCase();

function show(f: FormField | undefined, v: Answer) {
  if (Array.isArray(v)) return v.join(", ");
  if (typeof v === "boolean") return v ? "Yes" : "No";
  if (f?.type === "rating" && typeof v === "number") return `${v} of ${f.settings?.max ?? 5}`;
  return String(v ?? "");
}

/** What the person typed into the application form, question by question, as the form worded them. */
export default function CandidateApplication({ candidate: c }: { candidate: Candidate }) {
  const { forms, isLoading: loadingForms } = useForms();
  const { data: jobs, isLoading: loadingJobs } = useQuery<{ id: string; formTemplateId: string | null }[]>({ queryKey: ["/api/jobs"] });
  const answers = (c.applicationData && typeof c.applicationData === "object" ? c.applicationData : {}) as Record<string, Answer>;

  const rows = useMemo(() => {
    const job = Array.isArray(jobs) ? jobs.find((j) => j.id === c.jobId) : undefined;
    // the form the job uses now; an older answer to a question that has since been removed is still shown
    const form = forms.find((f) => f.id === job?.formTemplateId) ?? forms.find((f) => f.isDefault);
    const fields = (Array.isArray(form?.fields) ? form!.fields : []).filter((f) => !isLayout(f.type) && f.type !== "file");
    const known = new Set(fields.map((f) => f.id));
    const out: { key: string; label: string; value: string | null; removed?: boolean }[] = [];
    for (const f of fields) {
      const v = answers[f.id];
      const empty = v === undefined || v === null || v === "" || (Array.isArray(v) && v.length === 0);
      // already on the Profile tab
      if (!empty && (same(v, c.name) || same(v, c.email) || same(v, c.phone))) continue;
      if (empty && (f.settings?.showWhen || f.id === "name" || f.id === "email" || f.id === "phone")) continue;
      out.push({ key: f.id, label: f.label, value: empty ? null : show(f, v) });
    }
    for (const [k, v] of Object.entries(answers)) {
      if (known.has(k) || v === undefined || v === null || v === "" || same(v, c.name) || same(v, c.email) || same(v, c.phone)) continue;
      out.push({ key: k, label: "A question that is no longer on the form", value: show(undefined, v), removed: true });
    }
    return out;
  }, [forms, jobs, answers, c.jobId, c.name, c.email, c.phone]);

  if ((loadingForms || loadingJobs) && Object.keys(answers).length > 0) return <p role="status" className="px-6 py-8 text-[14px] text-[var(--lp-muted)]">Loading the application…</p>;
  const given = rows.filter((r) => r.value !== null);
  if (Object.keys(answers).length === 0 || given.length === 0 && rows.length === 0) {
    return (
      <div className="max-w-[560px] px-6 py-10">
        <h3 className="lp-serif text-[28px] leading-tight">No form answers on file</h3>
        <p className="mt-2 text-[14px] leading-relaxed text-[var(--lp-muted)]">
          {c.source === "application_form" ? "This person applied without answering any of the form's extra questions." : "This person was added by hand or imported, so there is no application form to show."} Their contact details and résumé are on the Profile tab.
        </p>
      </div>
    );
  }
  return (
    <div className="max-w-[640px] px-6 py-6">
      <p className="mb-4 text-[14px] text-[var(--lp-muted)]">Their answers to the application form. Name, email, phone and résumé are on the Profile tab.</p>
      <dl className="divide-y divide-[var(--lp-line)] border-y border-[var(--lp-line)]">
        {rows.map((r) => (
          <div key={r.key} className="py-3.5">
            <dt className={`text-[13px] font-medium ${r.removed ? "text-[var(--lp-muted)]" : "text-[var(--lp-ink-2)]"}`}>{r.label}</dt>
            <dd className={`mt-1 whitespace-pre-wrap break-words text-[15px] leading-relaxed ${r.value === null ? "text-[var(--lp-muted)]" : "text-[var(--lp-ink)]"}`}>
              {r.value === null ? "No answer" : https(r.value) ? <a href={https(r.value)!} target="_blank" rel="noopener noreferrer" className="lp-focus font-medium text-[var(--lp-green)] underline underline-offset-2">{r.value}</a> : r.value}
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
