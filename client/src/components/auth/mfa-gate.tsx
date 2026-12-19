import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { apiJson } from "@/lib/api";
import { useAuth } from "@/hooks/use-auth";
import { Loader2 } from "lucide-react";
import { AuthShell, AuthHeading, authUi } from "@/components/auth/auth-shell";

/** Directors, COOs, CEOs and admins must confirm with an authenticator app (a 6-digit code) before using HireOS. */
export function MfaGate() {
  const { user, refreshUser, logoutMutation } = useAuth();
  const factors = useQuery<{ factors: { id: string; status: string }[] }>({ queryKey: ["/api/auth/mfa/factors"], staleTime: 0 });
  const verified = factors.data?.factors.find((f) => f.status === "verified");
  const [enrol, setEnrol] = useState<{ factorId: string; secret: string; uri: string } | null>(null);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const enrolling = useRef(false); // setting up twice would delete the first key and show a dead one

  useEffect(() => {
    if (factors.data && !verified && !enrol && !enrolling.current) {
      enrolling.current = true;
      apiJson("POST", "/api/auth/mfa/enroll", {}).then(setEnrol).catch((e) => { setError(e.message); enrolling.current = false; });
    }
  }, [factors.data, verified, enrol]);

  const factorId = verified?.id ?? enrol?.factorId;
  async function submit() {
    if (!factorId) return;
    setBusy(true); setError(null);
    try { await apiJson("POST", "/api/auth/mfa/verify", { factorId, code }); await refreshUser(); }
    catch { setError("That code was not accepted. Check the code in your app and try again."); setCode(""); }
    finally { setBusy(false); }
  }

  return (
    <AuthShell>
      <AuthHeading title="Confirm it is you">
        {verified ? `Enter the 6-digit code from your authenticator app, ${user?.fullName ?? ""}.`
          : "Your role needs a second step at sign-in. Add HireOS to an authenticator app (Google Authenticator, Microsoft Authenticator, 1Password, Authy), then enter the code it shows."}
      </AuthHeading>
      <div className="space-y-5">
        {factors.isError ? <p className={authUi.error} role="alert">Could not load your sign-in settings. Reload the page, or sign out and sign in again.</p> : factors.isLoading || (!verified && !enrol && !error) ? <div className="flex justify-center py-6"><Loader2 className="h-6 w-6 animate-spin text-[var(--lp-muted)]" aria-label="Loading" /></div> : (
          <>
            {enrol && (
              <div className="space-y-2 text-[14px] text-[var(--lp-ink-2)]">
                <p>In your app choose “Enter a setup key” and type this key:</p>
                <code className="lp-mono block break-all rounded-[3px] border border-[var(--lp-line-strong)] bg-[var(--lp-card)] p-3 text-[13px] tracking-wide text-[var(--lp-ink)] select-all" data-testid="mfa-secret">{enrol.secret}</code>
                <p className={authUi.note}>Keep this key private. You will not be shown it again.</p>
              </div>
            )}
            <div>
              <label htmlFor="mfa-code" className={authUi.label}>6-digit code</label>
              <Input id="mfa-code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} placeholder="123456" value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} onKeyDown={(e) => { if (e.key === "Enter" && code.length === 6 && !busy) submit(); }}
                className={`${authUi.input} lp-mono h-12 text-center text-[22px] tracking-[0.4em]`} data-testid="mfa-code" />
            </div>
            {error && <p className={authUi.error} role="alert">{error}</p>}
            <Button className={authUi.button} disabled={busy || code.length !== 6 || !factorId} onClick={submit}>
              {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden /> : null}{verified ? "Verify" : "Turn on and continue"}
            </Button>
          </>
        )}
        <button className="lp-focus lp-link text-[13px] text-[var(--lp-muted)] hover:text-[var(--lp-ink)]" onClick={() => logoutMutation.mutate()}>Sign out</button>
      </div>
    </AuthShell>
  );
}
