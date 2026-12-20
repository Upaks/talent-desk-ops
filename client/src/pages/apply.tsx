import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useParams } from "wouter";
import { useMutation, useQuery } from "@tanstack/react-query";
import ReactMarkdown from "react-markdown";
import { ArrowLeft, ArrowRight, Check, Loader2, Lock } from "lucide-react";
import { apiJson } from "@/lib/api";
import { usePageScroll } from "@/hooks/use-page-scroll";
import { useToast } from "@/hooks/use-toast";
import { Turnstile } from "@/components/ui/turnstile";
import { isLayout, isShown, missingBasics, pagesOf, type FormField, type FormSettings } from "@/components/forms/form-types";
import { useFormTheme } from "@/components/forms/form-theme";
import { FormSheet, SectionHeading, problem } from "@/components/forms/form-preview";
import { Question, type Answer } from "@/components/forms/question-input";

/** Used when the job's form has no questions yet, so people can still apply. */
const BASIC_FIELDS: FormField[] = [
  { id: "name", type: "text", label: "Full name", required: true },
  { id: "email", type: "email", label: "Email address", required: true },
  { id: "phone", type: "phone", label: "Phone number", required: false },
  { id: "resume", type: "file", label: "Résumé", required: false },
];

/** What the public job endpoint returns: the job and the form it uses, nothing else about the company. */
interface PublicJob {
  company: string;
  title: string;
  description: string | null;
  department: string | null;
  employmentType: string | null;
  skills: string[];
  acceptingApplications: boolean;
  form: { name: string | null; fields: FormField[]; settings: FormSettings };
}

/** How the job description's Markdown looks: headings, bullets and bold only. Links and images are shown as plain text. */
const MD = {
  h1: (p: any) => <h2 className="mb-1 mt-4 text-[17px] font-semibold first:mt-0" {...strip(p)} />,
  h2: (p: any) => <h3 className="mb-1 mt-4 text-[16px] font-semibold first:mt-0" {...strip(p)} />,
  h3: (p: any) => <h4 className="mb-1 mt-3 text-[15px] font-semibold first:mt-0" {...strip(p)} />,
  p: (p: any) => <p className="mb-3 last:mb-0" {...strip(p)} />,
  ul: (p: any) => <ul className="mb-3 list-disc space-y-1 pl-5" {...strip(p)} />,
  ol: (p: any) => <ol className="mb-3 list-decimal space-y-1 pl-5" {...strip(p)} />,
  a: (p: any) => <span {...strip(p)} />,
  img: () => null,
};
const strip = ({ node: _n, ...rest }: any) => rest;
const pick = (fields: FormField[], id: string, type: FormField["type"]) => fields.find((f) => f.id === id) ?? fields.find((f) => f.type === type);
const TYPE_LABEL: Record<string, string> = { "full-time": "Full-time", "part-time": "Part-time", contract: "Contract", internship: "Internship", temporary: "Temporary", freelance: "Freelance" };
const nice = (s: string) => TYPE_LABEL[s.toLowerCase()] ?? s.replace(/[-_]/g, " ").replace(/^\w/, (c) => c.toUpperCase());

/** The public page where a candidate applies for a job. It follows the look chosen for the job's form. */
export default function ApplyPage() {
  usePageScroll();
  const params = useParams();
  const jobId = params?.jobId && /^[0-9a-f-]{36}$/i.test(params.jobId) ? params.jobId : null;
  const { toast } = useToast();

  const { data: job, isLoading, isError, error, refetch } = useQuery<PublicJob>({ queryKey: [`/api/public/jobs/${jobId}`], enabled: !!jobId, retry: (n, e) => (e as { status?: number })?.status !== 404 && n < 2 });
  // a form without a name or email question (older forms) still gets them, so nobody is stuck at the end with nothing to fix
  const fields = useMemo(() => {
    if (!job) return [];
    const base = job.form.fields?.length ? job.form.fields : BASIC_FIELDS;
    const lacking = missingBasics(base);
    const all = [
      ...(lacking.includes("a name question") ? [BASIC_FIELDS[0]] : []),
      ...(lacking.includes("an email question") ? [BASIC_FIELDS[1]] : []),
      ...base,
    ];
    // name and email are always needed to reach the applicant: never optional, never hidden by a rule
    const must = new Set([pick(all, "name", "text")?.id, pick(all, "email", "email")?.id]);
    return all.map((f) => (must.has(f.id) ? { ...f, required: true, settings: { ...f.settings, showWhen: undefined } } : f));
  }, [job]);
  const pages = useMemo(() => pagesOf(fields), [fields]);
  const theme = useFormTheme(job?.form.settings);

  const [answers, setAnswers] = useState<Record<string, Answer>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [resumeFile, setResumeFile] = useState<File | null>(null);
  const [page, setPage] = useState(0);
  const [consent, setConsent] = useState(false);
  const [consentError, setConsentError] = useState(false);
  const consentRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [done, setDone] = useState(false);
  const [more, setMore] = useState(false);
  const top = useRef<HTMLDivElement>(null);
  const descRef = useRef<HTMLDivElement>(null);
  const [clamped, setClamped] = useState(false); // the job description is taller than its collapsed box

  // a CAPTCHA answer works once; each upload or submit needs a fresh one
  const [capNonce, setCapNonce] = useState(0);
  const captchaRef = useRef<string | null>(null);
  const onCaptcha = useCallback((t: string) => { captchaRef.current = t; }, []);
  const onCaptchaExpire = useCallback(() => { captchaRef.current = null; }, []);
  const freshCaptcha = async () => {
    for (let i = 0; i < 100; i++) { if (captchaRef.current) { const t = captchaRef.current; captchaRef.current = null; setCapNonce((n) => n + 1); return t; } await new Promise((r) => setTimeout(r, 200)); }
    throw new Error("The security check did not finish. Please try again.");
  };

  // start every question from its default answer, once the form is known
  useEffect(() => {
    if (!job) return;
    setAnswers(Object.fromEntries(fields.filter((f) => f.defaultValue).map((f) => [f.id, f.defaultValue as Answer])));
    setPage(0);
  }, [job, fields]);
  useEffect(() => {
    if (!job) return;
    const t = document.title;
    document.title = `Apply: ${job.title} · ${job.company}`;
    return () => { document.title = t; };
  }, [job]);

  const submit = useMutation({
    mutationFn: (data: Record<string, unknown>) => apiJson("POST", `/api/public/jobs/${jobId}/apply`, data),
    onSuccess: () => {
      setDone(true);
      window.scrollTo({ top: 0 });
      try { const u = new URL(job?.form.settings.redirectUrl ?? ""); if (u.protocol === "https:") setTimeout(() => { window.location.href = u.href; }, 4000); } catch { /* no valid redirect */ }
    },
    onError: (e: Error) => toast({ title: "We couldn't send your application", description: e.message, variant: "destructive" }),
  });

  const at = Math.min(page, Math.max(0, pages.length - 1));
  useLayoutEffect(() => {
    const el = descRef.current;
    if (el && !more) setClamped(el.scrollHeight > el.clientHeight + 2);
  }); // runs after every render: cheap, and it follows window resizes through re-renders
  const current = pages[at] ?? [];
  const last = at >= pages.length - 1;
  const busy = uploading || submit.isPending;

  const check = (list: FormField[]) => {
    const e: Record<string, string> = {};
    for (const f of list) {
      if (isLayout(f.type) || !isShown(f, answers)) continue;
      const p = f.type === "file" ? (f.required && !resumeFile ? "Please attach your résumé as a PDF." : null) : problem(f, answers[f.id]);
      if (p) e[f.id] = p;
    }
    setErrors(e);
    if (Object.keys(e).length) requestAnimationFrame(() => top.current?.querySelector<HTMLElement>("[role=alert]")?.scrollIntoView({ block: "center", behavior: "smooth" }));
    return Object.keys(e).length === 0;
  };
  const go = (n: number) => { setPage(n); setErrors({}); requestAnimationFrame(() => top.current?.scrollIntoView({ block: "start", behavior: "smooth" })); };

  /** false = the file is refused and the field is cleared */
  const onFile = (f: File | undefined) => {
    if (f && f.size > 5 * 1024 * 1024) {
      toast({ title: "That file is too large", description: "Please choose a PDF under 5 MB.", variant: "destructive" });
      setResumeFile(null);
      return false;
    }
    if (f && f.type !== "application/pdf" && !/\.pdf$/i.test(f.name)) {
      toast({ title: "That isn't a PDF", description: "Please choose your résumé as a PDF file.", variant: "destructive" });
      setResumeFile(null);
      return false;
    }
    setResumeFile(f ?? null);
    if (f) setErrors((x) => { const n = { ...x }; for (const k of Object.keys(n)) if (fields.find((q) => q.id === k)?.type === "file") delete n[k]; return n; });
    return true;
  };

  async function send() {
    if (!jobId) return;
    const name = String(answers[(pick(fields, "name", "text"))?.id ?? "name"] ?? "").trim();
    const email = String(answers[(pick(fields, "email", "email"))?.id ?? "email"] ?? "").trim();
    const phone = String(answers[(pick(fields, "phone", "phone"))?.id ?? "phone"] ?? "").trim();
    if (!name || !email) { toast({ title: "Name and email needed", description: "Your name and email address are required so the team can reach you.", variant: "destructive" }); return; }

    // the résumé goes first (stored privately by our server; the browser never talks to the storage service)
    let resumePath: string | undefined;
    if (resumeFile) {
      setUploading(true);
      try {
        const body = new FormData();
        body.append("captchaToken", await freshCaptcha());
        body.append("resume", resumeFile);
        resumePath = (await apiJson<{ resumePath: string }>("POST", `/api/public/jobs/${jobId}/resume`, body)).resumePath;
      } catch (e: any) {
        toast({ title: "Your résumé didn't upload", description: e?.message || "Please try again.", variant: "destructive" });
        return; // a failed upload stops the submission
      } finally { setUploading(false); }
    }

    // answers to the form's own questions (the server checks them against the form again)
    const out: Record<string, unknown> = {};
    for (const f of fields) {
      if (f.type === "file" || isLayout(f.type) || !isShown(f, answers)) continue;
      const v = answers[f.id];
      if (v === undefined || v === null || v === "" || (Array.isArray(v) && v.length === 0)) continue;
      out[f.id] = v;
    }
    let captchaToken: string;
    try { captchaToken = await freshCaptcha(); }
    catch (e: any) { toast({ title: "Security check", description: e.message, variant: "destructive" }); return; }
    submit.mutate({ name, email, ...(phone ? { phone } : {}), ...(resumePath ? { resumePath } : {}), answers: out, consent: true, captchaToken });
  }

  const onSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    if (!check(current)) return;
    if (!last) return go(at + 1);
    // every page again, in case an answer changed after it was left behind
    for (let i = 0; i < pages.length - 1; i++) if (!check(pages[i])) { setPage(i); requestAnimationFrame(() => top.current?.scrollIntoView({ block: "start", behavior: "smooth" })); return; }
    if (!consent) { setConsentError(true); requestAnimationFrame(() => { consentRef.current?.focus(); consentRef.current?.scrollIntoView({ block: "center", behavior: "smooth" }); }); return; }
    send();
  };

  /* ---------- the states before the form ---------- */
  const notice = (title: string, body: React.ReactNode, action?: React.ReactNode) => (
    <FormSheet settings={undefined} className="!min-h-screen">
      <div className="py-10 text-center" role="status">
        <h1 className="text-[26px] font-semibold leading-tight">{title}</h1>
        <p className="mx-auto mt-2 max-w-[44ch] text-[15px] leading-relaxed text-[var(--f-muted)]">{body}</p>
        {action && <div className="mt-5">{action}</div>}
      </div>
    </FormSheet>
  );
  if (!jobId) return notice("This link doesn't work", "The application link is incomplete or has been mistyped. Ask the company to send it again.");
  if (isLoading) return <FormSheet settings={undefined} className="!min-h-screen"><div className="flex justify-center py-20"><Loader2 aria-label="Loading" className="h-7 w-7 animate-spin text-[var(--f-muted)]" /></div></FormSheet>;
  if (isError || !job) {
    const missing = (error as { status?: number } | null)?.status === 404;
    return missing
      ? notice("This job isn't available", "The role may have been filled or taken down. Check the link, or ask the company if it is still open.")
      : notice("We couldn't load this page", "Something went wrong on our side or with your connection.", <button type="button" onClick={() => refetch()} className="inline-flex h-11 items-center px-6 text-[14px] font-medium" style={{ background: "var(--f-accent)", color: "var(--f-accent-on)", borderRadius: "var(--f-radius)" }}>Try again</button>);
  }
  if (!job.acceptingApplications) return notice("Applications are closed", `${job.company} is no longer taking applications for ${job.title}.`);

  const settings = job.form.settings;
  const redirectHost = (() => { try { return settings.redirectUrl?.startsWith("https://") ? new URL(settings.redirectUrl).host : null; } catch { return null; } })();

  if (done) {
    return (
      <FormSheet settings={settings} className="!min-h-screen">
        <div className="py-8 text-center" role="status">
          <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-full" style={{ background: "var(--f-accent)", color: "var(--f-accent-on)" }}><Check aria-hidden className="h-7 w-7" /></span>
          <h1 className="mt-5 text-[26px] font-semibold leading-tight">Application received</h1>
          <p className="mx-auto mt-2 max-w-[44ch] whitespace-pre-line text-[15px] leading-relaxed text-[var(--f-muted)]">
            {settings.successMessage?.trim() || `Thank you for applying to ${job.title} at ${job.company}. We've received your application and will review it shortly.`}
          </p>
          {redirectHost && <p className="mx-auto mt-3 max-w-[44ch] text-[13px] text-[var(--f-muted)]">In a few seconds you'll be taken to {redirectHost}.</p>}
          <p className="mx-auto mt-6 max-w-[44ch] text-[13px] text-[var(--f-muted)]">You can close this page now.</p>
        </div>
      </FormSheet>
    );
  }

  const meta = [job.employmentType ? nice(job.employmentType) : null, job.department].filter(Boolean) as string[];
  const long = clamped || more;
  const btn = "inline-flex h-11 items-center justify-center gap-2 px-6 text-[14px] font-medium disabled:opacity-60";

  return (
    <FormSheet settings={settings} className="!min-h-screen">
      <div ref={top} className="scroll-mt-4">
        <header className="mb-7">
          <p className="text-[13px] font-medium text-[var(--f-muted)]">{job.company}</p>
          <h1 className="mt-1 break-words text-[30px] font-semibold leading-[1.1] tracking-[-0.01em]">{job.title}</h1>
          {meta.length > 0 && <p className="mt-2 text-[14px] text-[var(--f-muted)]">{meta.join("  ·  ")}</p>}
          {at === 0 && job.description?.trim() && (
            <div className="mt-4">
              <div ref={descRef} className={`relative max-w-[62ch] text-[15px] leading-relaxed ${!more ? "max-h-[11rem] overflow-hidden" : ""}`}>
                <ReactMarkdown components={MD}>{job.description}</ReactMarkdown>
                {clamped && !more && <div aria-hidden className="pointer-events-none absolute inset-x-0 bottom-0 h-10" style={{ background: "linear-gradient(to bottom, transparent, var(--f-card))" }} />}
              </div>
              {long && <button type="button" aria-expanded={more} onClick={() => setMore((m) => !m)} className="mt-1.5 text-[14px] font-medium underline underline-offset-4" style={{ color: "var(--f-accent)" }}>{more ? "Show less" : "Read more"}</button>}
            </div>
          )}
          {at === 0 && job.skills?.length > 0 && (
            <ul aria-label="Skills" className="mt-4 flex flex-wrap gap-1.5">
              {job.skills.map((s) => <li key={s} className="border px-2.5 py-1 text-[12.5px]" style={{ borderColor: "var(--f-line)", borderRadius: "var(--f-radius)" }}>{s}</li>)}
            </ul>
          )}
          <div className="mt-6 border-t" style={{ borderColor: "var(--f-line)" }} />
          {pages.length > 1 && (
            <div className="mt-5" role="group" aria-label={`Step ${at + 1} of ${pages.length}`}>
              <div className="flex gap-1.5" aria-hidden>{pages.map((_, i) => <span key={i} className="h-1 flex-1 rounded-full" style={{ background: i <= at ? "var(--f-accent)" : "var(--f-line)" }} />)}</div>
              <p className="mt-2 text-[12px] text-[var(--f-muted)]">Step {at + 1} of {pages.length}</p>
            </div>
          )}
        </header>

        <form noValidate onSubmit={onSubmit} className="grid grid-cols-1 gap-x-4 gap-y-6 sm:grid-cols-2">
          {current.filter((f) => isShown(f, answers)).map((f) => (
            <div key={f.id} className={f.settings?.width === "half" && !isLayout(f.type) ? "" : "sm:col-span-2"}>
              {f.type === "section" ? <SectionHeading field={f} /> : (
                <Question field={f} value={answers[f.id]} disabled={busy} invalid={!!errors[f.id]} error={errors[f.id]}
                  onFile={f.type === "file" ? onFile : undefined}
                  onChange={(v) => { setAnswers((a) => ({ ...a, [f.id]: v })); if (errors[f.id]) setErrors((x) => { const n = { ...x }; delete n[f.id]; return n; }); }} />
              )}
            </div>
          ))}

          {last && (
            <div className="grid gap-4 sm:col-span-2" data-consent>
              <label className="flex cursor-pointer items-start gap-3 border px-4 py-3.5 text-[14px] leading-relaxed transition-colors" style={{ borderColor: consentError ? "#c8442b" : consent ? "var(--f-accent)" : "var(--f-line)", borderRadius: "var(--f-radius)" }}>
                <input ref={consentRef} type="checkbox" checked={consent} disabled={busy} onChange={(e) => { setConsent(e.target.checked); setConsentError(false); }} aria-invalid={consentError || undefined} aria-describedby={consentError ? "apply-consent-e" : undefined} className="mt-1 h-4 w-4 shrink-0" style={{ accentColor: "var(--f-accent)" }} />
                <span>I agree that {job.company} may store and use my application details, including my résumé, to assess my application and contact me about it.</span>
              </label>
              {consentError && <p id="apply-consent-e" role="alert" className="-mt-2 text-[13px]" style={{ color: "#c8442b" }}>Tick the box above to send your application. We can only use it with your agreement.</p>}
              <div className="min-h-[65px] overflow-x-auto"><Turnstile key={capNonce} onVerify={onCaptcha} onExpire={onCaptchaExpire} theme={theme.dark ? "dark" : "light"} /></div>
            </div>
          )}

          <div className="mt-2 flex items-center justify-between gap-3 border-t pt-5 sm:col-span-2" style={{ borderColor: "var(--f-line)" }}>
            {at > 0 ? (
              <button type="button" disabled={busy} onClick={() => go(at - 1)} className={`${btn} border !px-4`} style={{ borderColor: "var(--f-line)", borderRadius: "var(--f-radius)" }}><ArrowLeft aria-hidden className="h-4 w-4" />Back</button>
            ) : <span />}
            <button type="submit" disabled={busy} className={btn} style={{ background: "var(--f-accent)", color: "var(--f-accent-on)", borderRadius: "var(--f-radius)" }}>
              {busy ? <><Loader2 aria-hidden className="h-4 w-4 animate-spin" />{uploading ? "Uploading résumé…" : "Sending…"}</> : last ? "Submit application" : <>Next<ArrowRight aria-hidden className="h-4 w-4" /></>}
            </button>
          </div>
          <p className="flex items-center gap-1.5 text-[12.5px] text-[var(--f-muted)] sm:col-span-2"><Lock aria-hidden className="h-3.5 w-3.5" />Your answers are sent securely to {job.company}.</p>
        </form>
      </div>
    </FormSheet>
  );
}
