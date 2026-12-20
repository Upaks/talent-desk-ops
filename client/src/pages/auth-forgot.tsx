import { useCallback, useState } from "react";
import { Link } from "wouter";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Turnstile } from "@/components/ui/turnstile";
import { apiJson } from "@/lib/api";
import { AuthShell, AuthHeading, authUi } from "@/components/auth/auth-shell";

/** First step of getting back in: the person types their address and we email a reset link. */
export default function AuthForgotPage() {
  const [email, setEmail] = useState("");
  const [token, setToken] = useState<string | null>(null);
  const [nonce, setNonce] = useState(0); // a CAPTCHA answer works once
  const [busy, setBusy] = useState(false), [error, setError] = useState<string | null>(null), [sent, setSent] = useState(false);
  const onVerify = useCallback((t: string) => setToken(t), []);
  const onExpire = useCallback(() => setToken(null), []);
  const valid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());

  async function submit() {
    setBusy(true); setError(null);
    try { await apiJson("POST", "/api/auth/forgot-password", { email: email.trim(), captchaToken: token }); setSent(true); }
    catch (e: any) { setError(e.message || "Something went wrong. Try again."); }
    finally { setBusy(false); setToken(null); setNonce((n) => n + 1); }
  }

  return (
    <AuthShell>
      {sent ? (
        <>
          <AuthHeading title="Check your email">If an account exists for {email.trim()}, we have sent a link to choose a new password. It works once and expires soon.</AuthHeading>
          <p className={authUi.note}>Nothing arrived? Look in your spam folder, or try again in a minute. If you ask more than once, only the newest email works.</p>
          <p className="mt-8 text-[14px]"><Link href="/auth" className={authUi.link}>Back to sign in</Link></p>
        </>
      ) : (
        <>
          <AuthHeading title="Reset your password">Enter the email you sign in with and we will send you a link.</AuthHeading>
          <form className="space-y-5" noValidate onSubmit={(e) => { e.preventDefault(); if (!busy && valid && token) submit(); }}>
            <div><label htmlFor="fp-email" className={authUi.label}>Email</label><Input id="fp-email" type="email" autoComplete="username" placeholder="you@company.com" value={email} onChange={(e) => setEmail(e.target.value)} className={authUi.input} /></div>
            <div className="min-h-[65px]"><Turnstile key={nonce} onVerify={onVerify} onExpire={onExpire} onError={() => setError("The security check could not load. Refresh the page.")} theme="light" /></div>
            {error && <p role="alert" className={authUi.error}>{error}</p>}
            <Button type="submit" className={authUi.button} disabled={busy || !valid || !token}>{busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden /> : null}Send reset link</Button>
          </form>
          <p className="mt-8 text-[14px]"><Link href="/auth" className={authUi.link}>Back to sign in</Link></p>
        </>
      )}
    </AuthShell>
  );
}
