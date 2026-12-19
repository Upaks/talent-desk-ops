import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, Search } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { apiJson } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { btnPrimary, btnQuiet, dialogCls, dialogDescCls, dialogHeaderCls, dialogTitleCls, footerCls } from "@/components/jobs/jobs-ui";
import { Avatar } from "@/components/candidates/candidate-ui";
import { errText, type WorkflowRow } from "./workflow-model";

/** A manual workflow starts for one candidate you choose. Same endpoint as before. */
export default function RunDialog({ wf, onClose }: { wf: WorkflowRow; onClose: () => void }) {
  const { toast } = useToast(); const qc = useQueryClient();
  const [cid, setCid] = useState(""); const [q, setQ] = useState("");
  const { data, isLoading, isError } = useQuery<{ items: { id: string; name: string; email: string }[]; total?: number }>({ queryKey: ["/api/candidates?limit=100"] });
  const run = useMutation({
    mutationFn: () => apiJson("POST", `/api/workflows/${wf.id}/run`, { candidateId: cid }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: [`/api/workflows/${wf.id}/executions`] }); toast({ title: "Started", description: "It will run in the background. Open Runs to follow it." }); onClose(); },
    onError: (e) => toast({ title: "Could not start it", description: errText(e), variant: "destructive" }),
  });
  const all = data?.items ?? [];
  const needle = q.trim().toLowerCase();
  const list = all.filter((c) => !needle || `${c.name} ${c.email}`.toLowerCase().includes(needle));
  return (
    <Dialog open onOpenChange={(o) => { if (!o && !run.isPending) onClose(); }}>
      <DialogContent className={`${dialogCls} max-w-[520px]`}>
        <DialogHeader className={dialogHeaderCls}>
          <DialogTitle className={dialogTitleCls}>Run it now</DialogTitle>
          <DialogDescription className={dialogDescCls}>Choose the candidate to run “{wf.name}” for. It runs once, in the background.</DialogDescription>
        </DialogHeader>
        <div className="min-h-0 flex-1 overflow-y-auto px-6 py-5">
          <div className="relative">
            <Search aria-hidden className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--lp-muted)]" />
            <input type="search" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search candidates" placeholder="Search by name or email" className="lp-focus h-10 w-full rounded-[3px] border border-[var(--lp-line-strong)] bg-[var(--lp-card)] pl-9 pr-3 text-[14px]" />
          </div>
          <div role="radiogroup" aria-label="Candidate" className="mt-3 max-h-[300px] overflow-y-auto rounded-[4px] border border-[var(--lp-line)] bg-[var(--lp-card)]">
            {isLoading ? <p className="px-4 py-6 text-center text-[14px] text-[var(--lp-muted)]">Loading candidates…</p>
              : isError ? <p role="alert" className="px-4 py-6 text-center text-[14px] text-[var(--lp-signal)]">Candidates could not be loaded.</p>
              : list.length === 0 ? <p className="px-4 py-6 text-center text-[14px] text-[var(--lp-muted)]">{all.length ? "No one matches." : "There are no candidates yet."}</p>
              : list.map((c) => (
                <label key={c.id} className={`flex cursor-pointer items-center gap-3 border-b border-[var(--lp-line)] px-4 py-2.5 last:border-b-0 hover:bg-[var(--lp-paper)] ${cid === c.id ? "bg-[var(--lp-green-soft)]" : ""}`}>
                  <input type="radio" name="wf-candidate" value={c.id} checked={cid === c.id} onChange={() => setCid(c.id)} className="h-4 w-4 accent-[var(--lp-green)]" />
                  <Avatar name={c.name} size={30} />
                  <span className="min-w-0"><span className="block truncate text-[14px] text-[var(--lp-ink)]">{c.name}</span><span className="block truncate text-[12px] text-[var(--lp-muted)]">{c.email}</span></span>
                </label>
              ))}
          </div>
          {data && data.total && data.total > all.length && <p className="mt-2 text-[12px] text-[var(--lp-muted)]">Showing the first {all.length} of {data.total} candidates. Search only looks through these.</p>}
        </div>
        <div className={footerCls}>
          <button type="button" onClick={onClose} disabled={run.isPending} className={btnQuiet}>Cancel</button>
          <button type="button" disabled={!cid || run.isPending} onClick={() => run.mutate()} className={btnPrimary}>{run.isPending && <Loader2 aria-hidden className="h-4 w-4 animate-spin" />}Run workflow</button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
