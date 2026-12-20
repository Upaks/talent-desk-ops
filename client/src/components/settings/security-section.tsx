import { useQuery } from "@tanstack/react-query";
import { Loader2, LogOut } from "lucide-react";
import { useAuth } from "@/hooks/use-auth";
import { btnOutline } from "@/components/jobs/jobs-ui";
import { Row, SectionHead, State } from "./settings-ui";
import { MFA_ROLES } from "./roles";

/** How you sign in and how protected the account is. Read-only for now: what can be changed here is limited by the sign-in service. */
export default function SecuritySection() {
  const { user, logoutMutation } = useAuth();
  const factors = useQuery<{ factors: { id: string; status: string }[] }>({ queryKey: ["/api/auth/mfa/factors"], staleTime: 0 });
  if (!user) return null;
  const required = MFA_ROLES.includes(user.role);
  const on = !!factors.data?.factors.some((f) => f.status === "verified");

  return (
    <section aria-labelledby="set-security">
      <SectionHead id="set-security" title="Security" desc="How you sign in and how well this account is protected." />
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
