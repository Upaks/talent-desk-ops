import { useState } from "react";
import { Loader2, ShieldAlert } from "lucide-react";
import { useMutation } from "@tanstack/react-query";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { apiJson } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { refreshCandidates } from "@/lib/candidate-actions";
import { btnDanger, btnOutline, btnQuiet, dialogCls, dialogDescCls, dialogHeaderCls, dialogTitleCls, field, footerCls, labelCls } from "@/components/jobs/jobs-ui";

const norm = (s: string) => s.normalize("NFC").trim().replace(/\s+/g, " ").toLowerCase();
const same = (a: string, b: string) => norm(a) === norm(b);

/**
 * "Erase this person": for when a candidate asks for their data to be deleted. Admin, CEO and COO only (the server and database check too).
 * The person has to type the candidate's name, so it cannot happen by a stray click.
 */
export default function CandidateErase({ candidate, onErased }: { candidate: { id: string; name: string }; onErased: () => void }) {
  const { toast } = useToast();
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState("");

  const erase = useMutation({
    mutationFn: () => apiJson("POST", `/api/candidates/${candidate.id}/erase`, { confirm: true }),
    onSuccess: () => {
      refreshCandidates(candidate.id);
      setOpen(false); setTyped("");
      toast({ title: "Candidate erased", description: "Their personal details were removed and the record was hidden from your lists." });
      onErased();
    },
    onError: (e: Error) => toast({ title: "Could not erase this candidate", description: e.message, variant: "destructive" }),
  });

  const ready = same(typed, candidate.name);
  return (
    <>
      <p className="text-[13px] leading-relaxed text-[var(--lp-muted)]">If this person asked for their data to be deleted, you can erase it here. This cannot be undone.</p>
      <button type="button" className={`${btnOutline} mt-3 !border-[var(--lp-signal)] !text-[var(--lp-signal)]`} onClick={() => setOpen(true)}>
        <ShieldAlert aria-hidden className="h-4 w-4" />Erase this person
      </button>
      <Dialog open={open} onOpenChange={(o) => { if (!erase.isPending) { setOpen(o); if (!o) setTyped(""); } }}>
        <DialogContent className={`${dialogCls} max-w-[520px]`}>
          <DialogHeader className={dialogHeaderCls}>
            <DialogTitle className={dialogTitleCls}>Erase {candidate.name}?</DialogTitle>
            <DialogDescription className={dialogDescCls}>
              This removes their name, email, phone, location, résumé, answers, notes, comments, interview and score comments, offer notes, and any emails still waiting to be sent. It cannot be undone.
            </DialogDescription>
          </DialogHeader>
          <form className="contents" onSubmit={(e) => { e.preventDefault(); if (ready && !erase.isPending) erase.mutate(); }}>
          <div className="space-y-3 px-6 py-5">
            <ul className="list-disc space-y-1 pl-5 text-[14px] leading-relaxed text-[var(--lp-ink-2)]">
              <li>The empty record is kept out of sight, so nothing personal remains in your lists.</li>
              <li>Emails already sent from your Gmail stay in your own mailbox. We cannot remove those.</li>
              <li>The action is written to the activity log.</li>
            </ul>
            <div>
              <label htmlFor="erase-name" className={labelCls}>Type their name to confirm: <span className="font-semibold text-[var(--lp-ink)]">{candidate.name}</span></label>
              <Input id="erase-name" className={field} value={typed} autoComplete="off" spellCheck={false} onChange={(e) => setTyped(e.target.value)} />
            </div>
          </div>
          <div className={footerCls}>
            <button type="button" className={btnQuiet} disabled={erase.isPending} onClick={() => { setOpen(false); setTyped(""); }}>Keep candidate</button>
            <button type="submit" className={btnDanger} disabled={!ready || erase.isPending}>
              {erase.isPending && <Loader2 aria-hidden className="h-4 w-4 animate-spin" />}Erase permanently
            </button>
          </div>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
