import { useEffect, useState } from "react";
import { queryClient } from "@/lib/queryClient";
import { useLocation } from "wouter";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { apiJson, setWorkspace } from "@/lib/api";
import { useAuth } from "@/hooks/use-auth";
import { Loader2 } from "lucide-react";
import { AuthShell, AuthHeading, authUi } from "@/components/auth/auth-shell";
import { PASSWORD_ATTRS, PasswordMeter, PasswordTools, passwordMeetsRules } from "@/components/auth/password-kit";

const strong = passwordMeetsRules;

/** Opened from the confirmation email: the person proves the mailbox is theirs by arriving here, then chooses a password. */
export default function AuthCompletePage() {
  const [, navigate] = useLocation();
  const { refreshUser } = useAuth();
  // read once; the address is cleaned below so the one-time token does not stay in the address bar or history
  const [kept] = useState(() => { const q = new URLSearchParams(window.location.search); return { tokenHash: q.get("token_hash") ?? "", type: q.get("type") ?? "" }; });
  const { tokenHash, type } = kept;
  const [pw, setPw] = useState(""), [pw2, setPw2] = useState("");
  const [show, setShow] = useState(false), [suggestion, setSuggestion] = useState("");
  const [busy, setBusy] = useState(false), [error, setError] = useState<string | null>(null);
  useEffect(() => { window.history.replaceState(null, "", window.location.pathname); }, []);
  const linkOk = /^[A-Za-z0-9_.-]{8,300}$/.test(tokenHash) && (type === "signup" || type === "magiclink");

  async function submit() {
    setBusy(true); setError(null);
    try { await apiJson("POST", "/api/auth/register/complete", { tokenHash: kept.tokenHash, type: kept.type, password: pw }); queryClient.clear(); setWorkspace(null); await refreshUser(); navigate("/dashboard"); }
    catch (e: any) { setError(e.message || "This link is not valid or has expired"); }
    finally { setBusy(false); }
  }

  return (
    <AuthShell>
      <AuthHeading title="Choose your password">{linkOk ? "Your email is confirmed. Choose a password to finish creating your account." : "This link is not valid or has expired. Request a new one from the sign-in page."}</AuthHeading>
      {linkOk && (
        <form className="space-y-5" onSubmit={(e) => { e.preventDefault(); if (!busy && strong(pw) && pw === pw2) submit(); }}>
          <div><label htmlFor="pw" className={authUi.label}>New password</label><Input id="pw" type={show ? "text" : "password"} autoComplete="new-password" {...PASSWORD_ATTRS} value={pw} maxLength={128} onChange={(e) => { setPw(e.target.value); setSuggestion(""); }} className={authUi.input} /><PasswordMeter value={pw} /></div>
          <div><label htmlFor="pw2" className={authUi.label}>Repeat the password</label><Input id="pw2" type={show ? "text" : "password"} autoComplete="new-password" {...PASSWORD_ATTRS} value={pw2} maxLength={128} onChange={(e) => setPw2(e.target.value)} className={authUi.input} /></div>
          <PasswordTools show={show} onToggle={() => setShow((s) => !s)} suggestion={suggestion} onPick={(p) => { setPw(p); setPw2(p); setShow(true); setSuggestion(p); }} />
          {pw2 && pw !== pw2 && <p role="status" className={authUi.error}>The two passwords do not match.</p>}
          {error && <p className={authUi.error} role="alert">{error}</p>}
          <Button type="submit" className={authUi.button} disabled={busy || !strong(pw) || pw !== pw2}>{busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden /> : null}Create account</Button>
        </form>
      )}
    </AuthShell>
  );
}
