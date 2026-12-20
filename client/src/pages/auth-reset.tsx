import { useEffect, useState } from "react";
import { Link, useLocation } from "wouter";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { apiJson } from "@/lib/api";
import { AuthShell, AuthHeading, authUi } from "@/components/auth/auth-shell";
import { PASSWORD_ATTRS, PasswordMeter, PasswordTools, passwordMeetsRules } from "@/components/auth/password-kit";

const strong = passwordMeetsRules;

/** Opened from the reset email: choose a new password. Everyone signed in as this person is signed out afterwards. */
export default function AuthResetPage() {
  const [, navigate] = useLocation();
  // read once; the address is cleaned below so the one-time token does not stay in the address bar or history
  const [kept] = useState(() => { const q = new URLSearchParams(window.location.search); return { tokenHash: q.get("token_hash") ?? "", type: q.get("type") ?? "" }; });
  const [pw, setPw] = useState(""), [pw2, setPw2] = useState("");
  const [show, setShow] = useState(false), [suggestion, setSuggestion] = useState("");
  const [busy, setBusy] = useState(false), [error, setError] = useState<string | null>(null);
  useEffect(() => { window.history.replaceState(null, "", window.location.pathname); }, []);
  const linkOk = /^[A-Za-z0-9_.-]{8,300}$/.test(kept.tokenHash) && kept.type === "recovery";

  async function submit() {
    setBusy(true); setError(null);
    try { await apiJson("POST", "/api/auth/reset-password", { tokenHash: kept.tokenHash, password: pw }); navigate("/auth?reset=1"); }
    catch (e: any) { setError(e.message || "This link is not valid or has expired"); }
    finally { setBusy(false); }
  }

  return (
    <AuthShell>
      <AuthHeading title="Choose a new password">{linkOk ? "Pick a password you don't use anywhere else." : "This link is not valid or has expired. Ask for a new one."}</AuthHeading>
      {linkOk ? (
        <form className="space-y-5" onSubmit={(e) => { e.preventDefault(); if (!busy && strong(pw) && pw === pw2) submit(); }}>
          <div><label htmlFor="rp-new" className={authUi.label}>New password</label><Input id="rp-new" type={show ? "text" : "password"} autoComplete="new-password" {...PASSWORD_ATTRS} value={pw} maxLength={128} onChange={(e) => { setPw(e.target.value); setSuggestion(""); }} className={authUi.input} /><PasswordMeter value={pw} /></div>
          <div><label htmlFor="rp-again" className={authUi.label}>Repeat the password</label><Input id="rp-again" type={show ? "text" : "password"} autoComplete="new-password" {...PASSWORD_ATTRS} value={pw2} maxLength={128} onChange={(e) => setPw2(e.target.value)} className={authUi.input} /></div>
          <PasswordTools show={show} onToggle={() => setShow((s) => !s)} suggestion={suggestion} onPick={(p) => { setPw(p); setPw2(p); setShow(true); setSuggestion(p); }} />
          {pw2 && pw !== pw2 && <p role="status" className={authUi.error}>The two passwords do not match.</p>}
          {error && <p role="alert" className={authUi.error}>{error} <Link href="/auth/forgot" className={authUi.link}>Send a new link</Link></p>}
          <Button type="submit" className={authUi.button} disabled={busy || !strong(pw) || pw !== pw2}>{busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden /> : null}Change password</Button>
        </form>
      ) : <p className="text-[14px]"><Link href="/auth/forgot" className={authUi.link}>Send a new link</Link></p>}
    </AuthShell>
  );
}
