import { useEffect, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { apiJson } from "@/lib/api";
import { queryClient } from "@/lib/queryClient";
import { useAuth } from "@/hooks/use-auth";
import { useToast } from "@/hooks/use-toast";
import { btnPrimary, field, hintCls } from "@/components/jobs/jobs-ui";
import { Row, SectionHead } from "./settings-ui";
import { roleLabel } from "./roles";

/** Your own details. The name is what teammates see on comments, interviews and approvals. */
export default function ProfileSection() {
  const { user, refreshUser } = useAuth();
  const { toast } = useToast();
  // the app shows the email when no name is stored; that is not a name to keep
  const stored = user ? (user.fullName === user.email ? "" : user.fullName.trim().replace(/\s+/g, " ")) : "";
  const [name, setName] = useState(stored);
  const [touched, setTouched] = useState(false);
  useEffect(() => { setName(stored); }, [stored]);

  const trimmed = name.trim().replace(/\s+/g, " ");
  const problem = !trimmed ? "Enter your name." : trimmed.length > 200 ? "Keep your name under 200 characters." : "";
  const dirty = !!user && trimmed !== stored;
  const save = useMutation({
    mutationFn: () => apiJson("PATCH", "/api/team/me", { fullName: trimmed }),
    onSuccess: async () => {
      await refreshUser();
      queryClient.invalidateQueries(); // lists that show names (interviews, comments, approvals) pick up the new one
      setTouched(false);
      toast({ title: "Profile saved" });
    },
    onError: (e: Error) => toast({ title: "Could not save your profile", description: e.message, variant: "destructive" }),
  });
  if (!user) return null;
  const others = user.memberships.filter((m) => m.accountId !== user.accountId);

  return (
    <section aria-labelledby="set-profile">
      <SectionHead id="set-profile" title="Profile" desc="How you appear to your teammates. Only your name can be changed here." />
      <form onSubmit={(e) => { e.preventDefault(); setTouched(true); if (!problem && dirty && !save.isPending) save.mutate(); }} noValidate>
        <Row label="Full name" htmlFor="pf-name" hint="Shown on comments, interviews, approvals and the emails you send.">
          <input id="pf-name" className={field} value={name} maxLength={200} autoComplete="name" onChange={(e) => setName(e.target.value)} onBlur={() => setTouched(true)}
            aria-invalid={touched && !!problem} aria-describedby={touched && problem ? "pf-name-e" : undefined} />
          {touched && problem && <p id="pf-name-e" role="alert" className="mt-1.5 text-[13px] text-[var(--lp-signal)]">{problem}</p>}
        </Row>
        <Row label="Email" hint="The address you sign in with.">
          <p className="break-all pt-2 text-[15px]">{user.email}</p>
        </Row>
        <Row label="Role" hint="Set by the people who manage your workspace. It decides which pages and actions you can use.">
          <p className="pt-2 text-[15px]">{roleLabel(user.role)}</p>
        </Row>
        <Row label="Workspace" hint={others.length ? "You belong to more than one. Switch between them from the menu at the top left." : undefined}>
          <p className="pt-2 text-[15px]">{user.accountName ?? "No workspace"}</p>
          {others.length > 0 && <p className={hintCls}>Also: {others.map((m) => `${m.accountName} (${roleLabel(m.role)})`).join(", ")}</p>}
        </Row>
        <div className="flex items-center gap-3 pt-6">
          <button type="submit" className={btnPrimary} disabled={!dirty || !!problem || save.isPending}>{save.isPending && <Loader2 aria-hidden className="h-4 w-4 animate-spin" />}Save changes</button>
          {dirty && !save.isPending && <button type="button" className="lp-focus text-[14px] text-[var(--lp-muted)] hover:text-[var(--lp-ink)]" onClick={() => { setName(stored); setTouched(false); }}>Undo</button>}
        </div>
      </form>
    </section>
  );
}
