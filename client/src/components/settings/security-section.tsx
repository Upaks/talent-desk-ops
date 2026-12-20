import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Check, Eye, EyeOff, Loader2, LogOut } from "lucide-react";
import { useAuth } from "@/hooks/use-auth";
import { apiJson } from "@/lib/api";
import { useToast } from "@/hooks/use-toast";
import { btnOutline, btnPrimary, field, hintCls, labelCls } from "@/components/jobs/jobs-ui";
import { Row, SectionHead, State } from "./settings-ui";
import { MFA_ROLES } from "./roles";

/** The same rules the server enforces. */
const RULES: { label: string; ok: (p: string) => boolean }[] = [
  { label: "At least 12 characters", ok: (p) => p.length >= 12 },
  { label: "An uppercase and a lowercase letter", ok: (p) => /[A-Z]/.test(p) && /[a-z]/.test(p) },
  { label: "A number", ok: (p) => /[0-9]/.test(p) },
  { label: "A symbol, like ! or ?", ok: (p) => /[^A-Za-z0-9]/.test(p) },
];

function PasswordForm() {
  const { toast } = useToast();
  const [cur, setCur] = useState(""), [next, setNext] = useState(""), [again, setAgain] = useState("");
  const [show, setShow] = useState(false);
  const [err, setErr] = useState("");
  const [done, setDone] = useState(false);
  const rulesOk = RULES.every((r) => r.ok(next)) && next.length <= 128;
  const same = next.length > 0 && next === again;
  const ready = !!cur && rulesOk && same && next !== cur;
  const change = useMutation({
    mutationFn: () => apiJson<{ otherSessionsEnded: boolean }>("POST", "/api/auth/password", { currentPassword: cur, newPassword: next }),
    onSuccess: (r) => {
      setCur(""); setNext(""); setAgain(""); setErr(""); setDone(true);
      toast({ title: "Password changed", description: r?.otherSessionsEnded === false ? "Other devices may still be signed in." : "Your other devices were signed out." });
    },
    onError: (e: Error) => { setDone(false); setErr(e.message || "The password could not be changed."); },
  });
  const type = show ? "text" : "password";
  return (
    <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); if (ready && !change.isPending) { setErr(""); setDone(false); change.mutate(); } }}>
      <div>
        <label htmlFor="pw-cur" className={labelCls}>Current password</label>
        <input id="pw-cur" type={type} autoComplete="current-password" className={field} value={cur} maxLength={128} onChange={(e) => { setCur(e.target.value); setErr(""); }} />
      </div>
      <div>
        <label htmlFor="pw-new" className={labelCls}>New password</label>
        <input id="pw-new" type={type} autoComplete="new-password" className={field} value={next} maxLength={128} aria-describedby="pw-rules" onChange={(e) => { setNext(e.target.value); setErr(""); setDone(false); }} />
        <ul id="pw-rules" className="mt-2 grid gap-x-4 gap-y-1 sm:grid-cols-2">
          {RULES.map((r) => {
            const ok = r.ok(next);
            return <li key={r.label} className={`flex items-center gap-1.5 text-[13px] ${ok ? "text-[var(--lp-green)]" : "text-[var(--lp-muted)]"}`}><Check aria-hidden className={`h-3.5 w-3.5 ${ok ? "" : "opacity-30"}`} />{r.label}<span className="sr-only">{ok ? " (done)" : " (not yet)"}</span></li>;
          })}
        </ul>
      </div>
      <div>
        <label htmlFor="pw-again" className={labelCls}>Type the new password again</label>
        <input id="pw-again" type={type} autoComplete="new-password" className={field} value={again} maxLength={128} onChange={(e) => { setAgain(e.target.value); setErr(""); }} />
        {again.length > 0 && !same && <p className={`${hintCls} !text-[var(--lp-signal)]`}>The two passwords do not match.</p>}
        {next.length > 0 && next === cur && <p className={`${hintCls} !text-[var(--lp-signal)]`}>Choose a password you have not used here before.</p>}
      </div>
      {err && <p role="alert" className="text-[13.5px] text-[var(--lp-signal)]">{err}</p>}
      {done && !err && <p role="status" className="text-[13.5px] text-[var(--lp-green)]">Your password is changed. Other devices are signed out; this one stays signed in.</p>}
      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" className={btnPrimary} disabled={!ready || change.isPending}>{change.isPending && <Loader2 aria-hidden className="h-4 w-4 animate-spin" />}Change password</button>
        <button type="button" className="lp-focus inline-flex items-center gap-1.5 text-[13.5px] text-[var(--lp-muted)] hover:text-[var(--lp-ink)]" aria-pressed={show} onClick={() => setShow((s) => !s)}>
          {show ? <EyeOff aria-hidden className="h-4 w-4" /> : <Eye aria-hidden className="h-4 w-4" />}{show ? "Hide passwords" : "Show passwords"}
        </button>
      </div>
    </form>
  );
}

/** How you sign in and how protected the account is. */
export default function SecuritySection() {
  const { user, logoutMutation } = useAuth();
  const factors = useQuery<{ factors: { id: string; status: string }[] }>({ queryKey: ["/api/auth/mfa/factors"], staleTime: 0 });
  if (!user) return null;
  const required = MFA_ROLES.includes(user.role);
  const on = !!factors.data?.factors.some((f) => f.status === "verified");

  return (
    <section aria-labelledby="set-security">
      <SectionHead id="set-security" title="Security" desc="How you sign in and how well this account is protected." />
      <Row label="Password" hint="Pick one you don't use anywhere else. Changing it signs you out on your other devices.">
        <PasswordForm />
      </Row>
      <Row label="Authenticator app" hint={required ? "Your role must confirm with an authenticator app each time you sign in." : "Required for Director, COO, CEO and Admin roles."}>
        <div className="pt-2">
          {factors.isLoading ? <Loader2 aria-label="Loading" className="h-4 w-4 animate-spin text-[var(--lp-muted)]" />
            : factors.isError ? <p role="alert" className="text-[14px] text-[var(--lp-signal)]">Could not check this. Reload the page to try again.</p>
            : on ? <State tone="on">On</State>
            : required ? <State tone="warn">Not set up yet</State>
            : <State tone="off">Optional for your role, and not set up</State>}
        </div>
      </Row>
      <Row label="This session" hint="Whether you confirmed with your authenticator app since signing in.">
        <div className="pt-2"><State tone={user.aal === "aal2" ? "on" : "off"}>{user.aal === "aal2" ? "Confirmed with your authenticator app" : "Signed in with your password"}</State></div>
      </Row>
      <Row label="Sign out" hint="Ends this session on this device.">
        <button type="button" className={btnOutline} disabled={logoutMutation.isPending} onClick={() => logoutMutation.mutate()}>
          {logoutMutation.isPending ? <Loader2 aria-hidden className="h-4 w-4 animate-spin" /> : <LogOut aria-hidden className="h-4 w-4" />}Sign out
        </button>
      </Row>
    </section>
  );
}
