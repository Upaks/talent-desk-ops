import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Loader2, LogOut } from "lucide-react";
import { PASSWORD_ATTRS, PasswordMeter, PasswordTools, passwordMeetsRules } from "@/components/auth/password-kit";
import { useAuth } from "@/hooks/use-auth";
import { apiJson } from "@/lib/api";
import { useToast } from "@/hooks/use-toast";
import { btnOutline, btnPrimary, field, hintCls, labelCls } from "@/components/jobs/jobs-ui";
import { Row, SectionHead, State } from "./settings-ui";
import { MFA_ROLES } from "./roles";

function PasswordForm() {
  const { toast } = useToast();
  const [cur, setCur] = useState(""), [next, setNext] = useState(""), [again, setAgain] = useState("");
  const [show, setShow] = useState(false);
  const [err, setErr] = useState("");
  const [done, setDone] = useState(false);
  const [suggestion, setSuggestion] = useState("");
  const rulesOk = passwordMeetsRules(next);
  const same = next.length > 0 && next === again;
  const ready = !!cur && rulesOk && same && next !== cur;
  const change = useMutation({
    mutationFn: () => apiJson<{ otherSessionsEnded: boolean }>("POST", "/api/auth/password", { currentPassword: cur, newPassword: next }),
    onSuccess: (r) => {
      setCur(""); setNext(""); setAgain(""); setErr(""); setDone(true); setSuggestion(""); setShow(false);
      toast({ title: "Password changed", description: r?.otherSessionsEnded === false ? "Other devices may still be signed in." : "Your other devices were signed out." });
    },
    onError: (e: Error) => { setDone(false); setErr(e.message || "The password could not be changed."); },
  });
  const type = show ? "text" : "password";
  return (
    <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); if (ready && !change.isPending) { setErr(""); setDone(false); change.mutate(); } }}>
      <div>
        <label htmlFor="pw-cur" className={labelCls}>Current password</label>
        <input id="pw-cur" type="password" autoComplete="current-password" className={field} value={cur} maxLength={128} onChange={(e) => { setCur(e.target.value); setErr(""); }} />
      </div>
      <div>
        <label htmlFor="pw-new" className={labelCls}>New password</label>
        <input id="pw-new" type={type} autoComplete="new-password" {...PASSWORD_ATTRS} className={field} value={next} maxLength={128} onChange={(e) => { setNext(e.target.value); setErr(""); setDone(false); setSuggestion(""); }} />
        <PasswordMeter value={next} />
      </div>
      <div>
        <label htmlFor="pw-again" className={labelCls}>Type the new password again</label>
        <input id="pw-again" type={type} autoComplete="new-password" {...PASSWORD_ATTRS} className={field} value={again} maxLength={128} onChange={(e) => { setAgain(e.target.value); setErr(""); }} />
        {again.length > 0 && !same && <p className={`${hintCls} !text-[var(--lp-signal)]`}>The two passwords do not match.</p>}
        {next.length > 0 && next === cur && <p className={`${hintCls} !text-[var(--lp-signal)]`}>Choose a password you have not used here before.</p>}
      </div>
      <PasswordTools show={show} onToggle={() => setShow((v) => !v)} suggestion={suggestion} onPick={(p) => { setNext(p); setAgain(p); setShow(true); setSuggestion(p); setErr(""); setDone(false); }} />
      {err && <p role="alert" className="text-[13.5px] text-[var(--lp-signal)]">{err}</p>}
      {done && !err && <p role="status" className="text-[13.5px] text-[var(--lp-green)]">Your password is changed. Other devices are signed out; this one stays signed in.</p>}
      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" className={btnPrimary} disabled={!ready || change.isPending}>{change.isPending && <Loader2 aria-hidden className="h-4 w-4 animate-spin" />}Change password</button>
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
