import { useCallback, useEffect, useState } from "react";
import { useLocation, useRoute } from "wouter";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Turnstile } from "@/components/ui/turnstile";
import { apiJson, setWorkspace } from "@/lib/api";
import { useAuth } from "@/hooks/use-auth";
import { queryClient } from "@/lib/queryClient";
import { Loader2 } from "lucide-react";
import { AuthShell, AuthHeading, authUi } from "@/components/auth/auth-shell";

const strong = (p: string) => p.length >= 12 && /[A-Z]/.test(p) && /[a-z]/.test(p) && /[0-9]/.test(p) && /[^A-Za-z0-9]/.test(p);
const ROLE_LABEL: Record<string, string> = { admin: "Admin", ceo: "CEO", coo: "COO", director: "Director", projectManager: "Project Manager", hiringManager: "Hiring Manager" };

/** Opened from an invitation email. The long token in the address is the proof; the server checks it. */
export default function AcceptInvitePage() {
  const [, params] = useRoute("/invite/:token");
  const token = params?.token ?? "";
  const [, navigate] = useLocation();
  const { user, refreshUser } = useAuth();
  const [info, setInfo] = useState<{ email: string; accountName: string; role: string } | null | "bad">(null);
  const [fullName, setFullName] = useState(""), [pw, setPw] = useState(""), [pw2, setPw2] = useState("");
  const [captcha, setCaptcha] = useState<string | null>(null);
  const [busy, setBusy] = useState(false), [error, setError] = useState<string | null>(null);
  const onExpire = useCallback(() => setCaptcha(null), []); // must stay the same function between renders, or the CAPTCHA widget is rebuilt on every keystroke
  const [capNonce, setCapNonce] = useState(0); // a CAPTCHA answer works once: show a fresh one after every attempt

  useEffect(() => { try { sessionStorage.setItem("hireos.next", `/invite/${token}`); } catch { /* ignore */ } }, [token]);
  useEffect(() => { apiJson("POST", "/api/auth/invite/peek", { token }).then(setInfo).catch(() => setInfo("bad")); }, [token]);

  async function accept(body: Record<string, unknown>) {
    setBusy(true); setError(null);
    try {
      const r = await apiJson("POST", "/api/auth/invite/accept", { token, ...body });
      try { sessionStorage.removeItem("hireos.next"); } catch { /* ignore */ }
      queryClient.clear();
      if (r?.accountId) setWorkspace(r.accountId);
      await refreshUser();
      navigate("/dashboard");
    } catch (e: any) { setError(e.message || "This invitation could not be accepted"); }
    finally { setBusy(false); setCaptcha(null); setCapNonce((n) => n + 1); }
  }

  const spin = <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />;
  return (
    <AuthShell>
      {info === null ? <div className="flex justify-center py-10"><Loader2 className="h-6 w-6 animate-spin text-[var(--lp-muted)]" aria-label="Loading" /></div>
      : info === "bad" ? (
        <AuthHeading title="Invitation not valid">This invitation has expired, was cancelled, or has already been used. Ask your administrator to send a new one.</AuthHeading>
      ) : (
        <>
          <AuthHeading title={`Join ${info.accountName}`}>You have been invited as {ROLE_LABEL[info.role] ?? info.role} using {info.email}.</AuthHeading>
          <div className="space-y-5">
            {user ? (
              user.email.toLowerCase() === info.email.toLowerCase() ? (
                <Button className={authUi.button} disabled={busy} onClick={() => accept({})}>{busy ? spin : null}Accept invitation</Button>
              ) : <p className={authUi.note}>You are signed in as {user.email}. Sign out and open this link again to join as {info.email}.</p>
            ) : (
              <form className="space-y-5" onSubmit={(e) => { e.preventDefault(); if (!busy && captcha && fullName.trim() && strong(pw) && pw === pw2) accept({ fullName: fullName.trim(), password: pw, captchaToken: captcha }); }}>
                <p className={authUi.note}>Already have a HireOS account with this email? <a className={authUi.link} href="/auth">Sign in</a> and you will come back here.</p>
                <div><label htmlFor="fn" className={authUi.label}>Your full name</label><Input id="fn" autoComplete="name" value={fullName} onChange={(e) => setFullName(e.target.value)} className={authUi.input} /></div>
                <div><label htmlFor="pw" className={authUi.label}>Choose a password</label><Input id="pw" type="password" autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} className={authUi.input} /></div>
                <div><label htmlFor="pw2" className={authUi.label}>Repeat the password</label><Input id="pw2" type="password" autoComplete="new-password" value={pw2} onChange={(e) => setPw2(e.target.value)} className={authUi.input} /></div>
                <p className={authUi.note}>At least 12 characters with an uppercase letter, a lowercase letter, a number and a symbol.</p>
                <div className="min-h-[65px]"><Turnstile key={capNonce} onVerify={setCaptcha} onExpire={onExpire} theme="light" /></div>
                <Button type="submit" className={authUi.button} disabled={busy || !captcha || !fullName.trim() || !strong(pw) || pw !== pw2}>{busy ? spin : null}Create my account</Button>
              </form>
            )}
            {error && <p className={authUi.error} role="alert">{error}</p>}
          </div>
        </>
      )}
    </AuthShell>
  );
}
