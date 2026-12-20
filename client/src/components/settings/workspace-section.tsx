import { useEffect, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { apiJson } from "@/lib/api";
import { queryClient } from "@/lib/queryClient";
import { useAuth } from "@/hooks/use-auth";
import { useToast } from "@/hooks/use-toast";
import { btnPrimary, field } from "@/components/jobs/jobs-ui";
import { Row, SectionHead } from "./settings-ui";

/** The workspace name is the company name candidates see in emails and offers. */
export default function WorkspaceSection() {
  const { user, refreshUser } = useAuth();
  const { toast } = useToast();
  const stored = user?.accountName ?? "";
  const [name, setName] = useState(stored);
  useEffect(() => { setName(stored); }, [stored]);
  const clean = name.replace(/\s+/g, " ").trim();
  const bad = /[<>\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]/.test(clean);
  const problem = !clean ? "Enter a name." : clean.length > 100 ? "Keep the name under 100 characters." : bad ? "Some characters in that name are not allowed." : "";
  const dirty = clean !== stored;
  const save = useMutation({
    mutationFn: () => apiJson("PUT", "/api/team/workspace", { name: clean }),
    onSuccess: async () => { await refreshUser(); queryClient.invalidateQueries(); toast({ title: "Workspace renamed", description: "Emails sent from now on use the new name." }); },
    onError: (e: Error) => toast({ title: "Could not rename", description: e.message, variant: "destructive" }),
  });
  if (!user) return null;
  return (
    <section aria-labelledby="set-workspace">
      <SectionHead id="set-workspace" title="Workspace" desc="The name of your company as candidates see it." />
      <form onSubmit={(e) => { e.preventDefault(); if (dirty && !problem && !save.isPending) save.mutate(); }} noValidate>
        <Row label="Workspace name" htmlFor="ws-name" hint="Used as {{companyName}} in emails and shown on offers. Emails already sent keep the old name.">
          <input id="ws-name" className={field} value={name} maxLength={100} onChange={(e) => setName(e.target.value)} aria-invalid={dirty && !!problem} aria-describedby={dirty && problem ? "ws-name-e" : undefined} />
          {dirty && problem && <p id="ws-name-e" role="alert" className="mt-1.5 text-[13px] text-[var(--lp-signal)]">{problem}</p>}
        </Row>
        <div className="flex items-center gap-3 pt-6">
          <button type="submit" className={btnPrimary} disabled={!dirty || !!problem || save.isPending}>{save.isPending && <Loader2 aria-hidden className="h-4 w-4 animate-spin" />}Rename workspace</button>
          {dirty && !save.isPending && <button type="button" className="lp-focus text-[14px] text-[var(--lp-muted)] hover:text-[var(--lp-ink)]" onClick={() => setName(stored)}>Undo</button>}
        </div>
      </form>
    </section>
  );
}
