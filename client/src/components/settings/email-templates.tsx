import { useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { apiJson } from "@/lib/api";
import { queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { useAuth } from "@/hooks/use-auth";
import { btnOutline, btnPrimary, field, hintCls, labelCls } from "@/components/jobs/jobs-ui";
import { SectionHead } from "./settings-ui";

interface Tpl { key: string; subject: string; body: string; isCustom: boolean }
interface Resp { variables: string[]; items: Tpl[]; companyName: string; signOff: string | null }

const NAMES: Record<string, string> = {
  welcome: "Application received", interview_invitation: "Interview invitation", interview_confirmation: "Interview confirmation",
  rejection: "Rejection", talent_pool: "Talent pool", offer: "Job offer", assessment: "Assessment", onboarding: "Onboarding", direct: "Direct message",
};
/** What triggers each email, in plain words. */
const WHEN: Record<string, string> = {
  welcome: "Sent by a workflow, for example when someone applies", interview_invitation: "When you invite a candidate to pick a time", interview_confirmation: "When an interview is booked or scheduled",
  rejection: "When you reject a candidate and choose to email them", talent_pool: "When you add a candidate to the talent pool and choose to email them", offer: "When you send an offer and choose to email it",
  assessment: "Sent by a workflow", onboarding: "Sent by a workflow",
};
const NEEDS: Record<string, string> = { interview_invitation: "bookingLink", offer: "offerUrl" };
/** What each placeholder turns into. `example` is only used for the preview; real emails use the real details. */
const VARS: Record<string, { what: string; example: string }> = {
  candidateName: { what: "The candidate's name, as it is on their profile", example: "Amara" },
  jobTitle: { what: "The job they applied for. If they have none, it reads “the position”", example: "Senior Designer" },
  companyName: { what: "Your workspace name. It is the name you gave the workspace when you signed up", example: "" },
  senderName: { what: "Who the email is signed by. See “Who emails are signed by” above", example: "" },
  bookingLink: { what: "Their own link to pick an interview time. It only works for them", example: "https://yourcompany.com/book/…" },
  offerUrl: { what: "Their own link to read the offer and accept or decline it", example: "https://yourcompany.com/offer/…" },
  interviewTime: { what: "The date and time of their interview, in the time zone of the person interviewing", example: "Tuesday 14 May, 10:00 AM" },
};
const VAR_HELP: Record<string, string> = Object.fromEntries(Object.entries(VARS).map(([k, v]) => [k, v.what]));
const KEY = ["/api/email-templates"];
const wordsIn = (s: string) => Array.from(s.matchAll(/\{\{\s*([A-Za-z]+)\s*\}\}/g), (m) => m[1]);

/** Wording of the emails HireOS sends for your workspace. Plain text only. Same endpoints and rules as before. */
export default function EmailTemplates() {
  const { toast } = useToast();
  const { user } = useAuth();
  const { data, isLoading, isError, error, refetch } = useQuery<Resp>({ queryKey: KEY });
  const [signMode, setSignMode] = useState<"person" | "custom">("person");
  const [signName, setSignName] = useState("");
  useEffect(() => { if (data) { setSignMode(data.signOff ? "custom" : "person"); setSignName(data.signOff ?? ""); } }, [data?.signOff]); // eslint-disable-line react-hooks/exhaustive-deps
  const signBad = signMode === "custom" && (!signName.trim() || /[<>"\\\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]/.test(signName));
  const signDirty = !!data && (signMode === "custom" ? signName.trim() !== (data.signOff ?? "") : !!data.signOff);
  const saveSign = useMutation({
    mutationFn: () => apiJson("PUT", "/api/email-templates/sign-off", { name: signMode === "custom" ? signName.trim() : null }),
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: KEY }); toast({ title: "Saved", description: signMode === "custom" ? "New emails are signed with this name." : "Emails are signed by the person who sends them." }); },
    onError: (e: Error) => toast({ title: "Could not save", description: e.message, variant: "destructive" }),
  });
  const [sel, setSel] = useState("welcome");
  const [pending, setPending] = useState<string | null>(null); // a template the person asked for while this one has unsaved changes
  const [confirmReset, setConfirmReset] = useState(false);
  const current = data?.items.find((t) => t.key === sel);
  const [subject, setSubject] = useState(""), [body, setBody] = useState("");
  const bodyRef = useRef<HTMLTextAreaElement>(null);
  useEffect(() => { if (current) { setSubject(current.subject); setBody(current.body); } }, [current?.key, current?.subject, current?.body]);

  const save = useMutation({
    mutationFn: () => apiJson("PUT", `/api/email-templates/${sel}`, { subject: subject.trim(), body: body.trim() }),
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: KEY }); toast({ title: "Template saved" }); },
    onError: (e: Error) => toast({ title: "Could not save", description: e.message, variant: "destructive" }),
  });
  const reset = useMutation({
    mutationFn: () => apiJson("DELETE", `/api/email-templates/${sel}`),
    onSuccess: () => { setConfirmReset(false); queryClient.invalidateQueries({ queryKey: KEY }); toast({ title: "Back to the standard wording" }); },
    onError: (e: Error) => { setConfirmReset(false); toast({ title: "Could not reset", description: e.message, variant: "destructive" }); },
  });

  const allowed = useMemo(() => new Set(data?.variables ?? []), [data?.variables]);
  const dirty = !!current && (subject !== current.subject || body !== current.body);
  const problem = useMemo(() => {
    if (!current) return "";
    if (!subject.trim()) return "The subject can't be empty.";
    if (/[\r\n]/.test(subject)) return "The subject must be one line.";
    if (!body.trim()) return "The message can't be empty.";
    const bad = [...wordsIn(subject), ...wordsIn(body)].find((w) => !allowed.has(w));
    if (bad) return `{{${bad}}} isn't a placeholder HireOS knows. Use the buttons below.`;
    const need = NEEDS[sel];
    if (need && !wordsIn(body).includes(need)) return `This email must include {{${need}}}. ${VAR_HELP[need]} would be missing otherwise.`;
    return "";
  }, [current, subject, body, sel, allowed]);

  // the preview fills the placeholders with sample details so you can read the email as a candidate would
  const sample = useMemo<Record<string, string>>(() => ({
    ...Object.fromEntries(Object.entries(VARS).map(([k, v]) => [k, v.example])),
    companyName: data?.companyName || "Your company",
    senderName: (signMode === "custom" && signName.trim()) || (user?.fullName && user.fullName !== user.email ? user.fullName : "The person sending it"),
  }), [data?.companyName, signMode, signName, user?.fullName, user?.email]);
  const fill = (s: string) => s.replace(/\{\{\s*([A-Za-z]+)\s*\}\}/g, (_m, k: string) => sample[k] ?? "");
  const choose = (k: string) => { if (k === sel) return; if (dirty) setPending(k); else setSel(k); };
  const insert = (v: string) => {
    const el = bodyRef.current, tag = `{{${v}}}`;
    if (!el) return setBody((b) => b + tag);
    const a = el.selectionStart ?? body.length, z = el.selectionEnd ?? a;
    setBody(body.slice(0, a) + tag + body.slice(z));
    requestAnimationFrame(() => { el.focus(); el.setSelectionRange(a + tag.length, a + tag.length); });
  };

  if (isLoading) return <div className="flex justify-center py-16"><Loader2 aria-label="Loading" className="h-6 w-6 animate-spin text-[var(--lp-muted)]" /></div>;
  if (isError || !data) return (
    <p role="alert" className="py-6 text-[14px] text-[var(--lp-signal)]">
      {(error as { status?: number } | null)?.status === 403 ? "Only Admin, CEO and COO can edit email wording." : "Email wording could not be loaded."}{" "}
      <button type="button" className="lp-focus lp-link font-medium" onClick={() => refetch()}>Try again</button>
    </p>
  );

  return (
    <section aria-labelledby="set-emails">
      <SectionHead id="set-emails" title="Email wording" desc="What candidates read. Emails go out from the Gmail account of the person who triggers them. Words in double braces are filled in for each candidate." />
      <div className="mt-6 border-b border-[var(--lp-line)] pb-6">
        <h3 className="text-[15px] font-medium">Who emails are signed by</h3>
        <p className="mt-1 max-w-[62ch] text-[13.5px] leading-relaxed text-[var(--lp-muted)]">
          This fills {"{{senderName}}"} and the name shown next to the sender's address. The address itself is always the sender's own Gmail, because that is where the email is sent from.
        </p>
        <fieldset className="mt-3 space-y-2">
          <legend className="sr-only">Who emails are signed by</legend>
          <label className="flex cursor-pointer items-start gap-2.5 text-[14px]"><input type="radio" name="signmode" className="mt-1 accent-[var(--lp-green)]" checked={signMode === "person"} onChange={() => setSignMode("person")} /><span>The person who sends it <span className="text-[var(--lp-muted)]">(standard)</span></span></label>
          <label className="flex cursor-pointer items-start gap-2.5 text-[14px]"><input type="radio" name="signmode" className="mt-1 accent-[var(--lp-green)]" checked={signMode === "custom"} onChange={() => setSignMode("custom")} /><span>A name I choose, for example “The {data.companyName || "Acme"} hiring team”</span></label>
        </fieldset>
        {signMode === "custom" && (
          <div className="mt-3 max-w-[420px]">
            <label htmlFor="sign-name" className="sr-only">Name to sign emails with</label>
            <input id="sign-name" className={field} value={signName} maxLength={80} placeholder={`The ${data.companyName || "Acme"} hiring team`} onChange={(e) => setSignName(e.target.value.replace(/[\r\n]+/g, " "))} />
            {signBad && signName.trim() === "" && <p className={`${hintCls}`}>Enter the name to sign with.</p>}
            {signBad && signName.trim() !== "" && <p role="alert" className={`${hintCls} !text-[var(--lp-signal)]`}>Use letters and numbers. The characters &lt; &gt; and " are not allowed.</p>}
          </div>
        )}
        <div className="mt-3"><button type="button" className={btnPrimary} disabled={!signDirty || signBad || saveSign.isPending} onClick={() => saveSign.mutate()}>{saveSign.isPending && <Loader2 aria-hidden className="h-4 w-4 animate-spin" />}Save</button></div>
      </div>

      <div className="mt-6 grid gap-8 lg:grid-cols-[250px_minmax(0,1fr)]">
        <nav aria-label="Emails" className="-mx-1 flex gap-1 overflow-x-auto px-1 pb-1 lg:mx-0 lg:block lg:space-y-0.5 lg:overflow-visible lg:px-0 lg:pb-0">
          {data.items.map((t) => {
            const on = t.key === sel;
            return (
              <button key={t.key} type="button" aria-current={on ? "true" : undefined} onClick={() => choose(t.key)}
                className={`lp-focus flex shrink-0 items-center gap-2 rounded-[3px] px-3 py-2 text-left text-[14px] transition-colors lg:w-full ${on ? "bg-[var(--lp-card)] font-medium shadow-[inset_0_0_0_1px_var(--lp-line)]" : "text-[var(--lp-ink-2)] hover:bg-[rgba(22,20,15,0.05)]"}`}>
                <span className="whitespace-nowrap lg:whitespace-normal">{NAMES[t.key] ?? t.key}</span>
                {t.isCustom && <span title="Customised" aria-label="Customised" className="ml-auto h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--lp-green)]" />}
              </button>
            );
          })}
        </nav>

        <form onSubmit={(e) => { e.preventDefault(); if (dirty && !problem && !save.isPending) save.mutate(); }} className="min-w-0">
          <h3 className="lp-serif text-[26px] leading-none">{NAMES[sel] ?? sel}</h3>
          <p className="mt-1.5 text-[13px] text-[var(--lp-muted)]">{WHEN[sel] ? `${WHEN[sel]} · ` : ""}{current?.isCustom ? "Customised" : "Standard wording"}</p>

          <div className="mt-5">
            <label htmlFor="tpl-subject" className={labelCls}>Subject</label>
            <input id="tpl-subject" className={field} value={subject} maxLength={300} onChange={(e) => setSubject(e.target.value.replace(/[\r\n]+/g, " "))} />
          </div>
          <div className="mt-4">
            <label htmlFor="tpl-body" className={labelCls}>Message</label>
            <textarea id="tpl-body" ref={bodyRef} rows={13} maxLength={20000} value={body} onChange={(e) => setBody(e.target.value)}
              className="lp-focus w-full rounded-[3px] border border-[var(--lp-line-strong)] bg-[var(--lp-card)] px-3 py-2.5 text-[15px] leading-relaxed text-[var(--lp-ink)] focus-visible:border-[var(--lp-green)]" />
          </div>

          <fieldset className="mt-4">
            <legend className="text-[13px] font-medium text-[var(--lp-ink-2)]">Add a placeholder at the cursor</legend>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {data.variables.map((v) => (
                <button key={v} type="button" title={VAR_HELP[v]} onClick={() => insert(v)}
                  className="lp-focus lp-mono rounded-[3px] border border-[var(--lp-line-strong)] bg-[var(--lp-card)] px-2 py-1 text-[12px] text-[var(--lp-ink-2)] hover:border-[var(--lp-ink)]">{`{{${v}}}`}</button>
              ))}
            </div>
            <p className={hintCls}>{NEEDS[sel] ? `This email has to keep {{${NEEDS[sel]}}}. ` : ""}Each placeholder is replaced with that candidate's own details when the email is sent.</p>
          </fieldset>

          <details className="mt-4 rounded-[3px] border border-[var(--lp-line)] bg-[var(--lp-card)] px-4 py-3">
            <summary className="lp-focus cursor-pointer text-[14px] font-medium">What each placeholder becomes</summary>
            <dl className="mt-3 space-y-2.5">
              {data.variables.map((v) => (
                <div key={v}><dt className="lp-mono text-[12.5px] text-[var(--lp-ink)]">{`{{${v}}}`}</dt><dd className="text-[13.5px] leading-snug text-[var(--lp-muted)]">{VAR_HELP[v] ?? ""}{sample[v] ? <> · for example <span className="text-[var(--lp-ink-2)]">{sample[v]}</span></> : null}</dd></div>
              ))}
            </dl>
          </details>

          <div className="mt-4">
            <h4 className="text-[13px] font-medium text-[var(--lp-ink-2)]">Preview with sample details</h4>
            <div className="mt-2 rounded-[3px] border border-[var(--lp-line)] bg-[var(--lp-paper-2)] px-4 py-3">
              <p className="text-[14.5px] font-medium text-[var(--lp-ink)]">{fill(subject) || " "}</p>
              <div className="mt-2 whitespace-pre-wrap break-words text-[14px] leading-relaxed text-[var(--lp-ink-2)]">{fill(body)}</div>
            </div>
            <p className={hintCls}>This is how it reads. Each real email uses the real candidate, job and links.</p>
          </div>

          {problem && dirty && <p role="alert" className="mt-4 text-[13.5px] text-[var(--lp-signal)]">{problem}</p>}

          <div className="mt-6 flex flex-wrap items-center gap-3 border-t border-[var(--lp-line)] pt-5">
            <button type="submit" className={btnPrimary} disabled={!dirty || !!problem || save.isPending}>{save.isPending && <Loader2 aria-hidden className="h-4 w-4 animate-spin" />}Save wording</button>
            {dirty && !save.isPending && <button type="button" className="lp-focus text-[14px] text-[var(--lp-muted)] hover:text-[var(--lp-ink)]" onClick={() => { if (current) { setSubject(current.subject); setBody(current.body); } }}>Undo changes</button>}
            <button type="button" className={`${btnOutline} !h-11 ml-auto`} disabled={!current?.isCustom || reset.isPending} onClick={() => setConfirmReset(true)}>Use standard wording</button>
          </div>
        </form>
      </div>

      <AlertDialog open={!!pending} onOpenChange={(o) => !o && setPending(null)}>
        <AlertDialogContent className="lp-root rounded-[6px] border-[var(--lp-line-strong)] bg-[var(--lp-card)] text-[var(--lp-ink)]">
          <AlertDialogHeader><AlertDialogTitle className="lp-serif text-[28px] font-normal">Leave without saving?</AlertDialogTitle><AlertDialogDescription>Your changes to “{NAMES[sel] ?? sel}” haven't been saved. If you switch now they are lost.</AlertDialogDescription></AlertDialogHeader>
          <AlertDialogFooter><AlertDialogCancel className={btnOutline}>Keep editing</AlertDialogCancel><AlertDialogAction className={btnPrimary} onClick={() => { if (pending) setSel(pending); setPending(null); }}>Discard and switch</AlertDialogAction></AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={confirmReset} onOpenChange={(o) => !o && !reset.isPending && setConfirmReset(false)}>
        <AlertDialogContent className="lp-root rounded-[6px] border-[var(--lp-line-strong)] bg-[var(--lp-card)] text-[var(--lp-ink)]">
          <AlertDialogHeader><AlertDialogTitle className="lp-serif text-[28px] font-normal">Go back to the standard wording?</AlertDialogTitle><AlertDialogDescription>Your customised “{NAMES[sel] ?? sel}” email is replaced by HireOS's standard text from now on. This can't be undone.</AlertDialogDescription></AlertDialogHeader>
          <AlertDialogFooter><AlertDialogCancel className={btnOutline}>Keep mine</AlertDialogCancel><AlertDialogAction className={btnPrimary} disabled={reset.isPending} onClick={(e) => { e.preventDefault(); reset.mutate(); }}>{reset.isPending && <Loader2 aria-hidden className="h-4 w-4 animate-spin" />}Use standard wording</AlertDialogAction></AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}
