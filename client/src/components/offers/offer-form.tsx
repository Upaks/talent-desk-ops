import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import BookingLinkDialog from "@/components/candidates/booking-link-dialog";
import type { Offer } from "@/types";
import { useRef, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { apiJson, apiRequest, queryClient } from "@/lib/queryClient";
import { refreshCandidates, emailNote } from "@/lib/candidate-actions";
import { useToast } from "@/hooks/use-toast";
import { Loader2 } from "lucide-react";

const PERIODS = [["year", "per year"], ["month", "per month"], ["day", "per day"], ["hour", "per hour"], ["one_time", "one-time"]] as const;

export default function OfferForm({ candidate, open, onOpenChange }: { candidate: { id: string; name: string; email: string; status?: string; job?: { title: string } | null }; open: boolean; onOpenChange: (o: boolean) => void }) {
  const { toast } = useToast();
  const [offerType, setOfferType] = useState("Full-time");
  const [amount, setAmount] = useState("");
  const [currency, setCurrency] = useState("USD");
  const [period, setPeriod] = useState<string>("year");
  const [compNotes, setCompNotes] = useState("");
  const [startDate, setStartDate] = useState("");
  const [notes, setNotes] = useState("");
  const [validDays, setValidDays] = useState("7");
  const [sendEmail, setSendEmail] = useState(true);
  const [link, setLink] = useState<string | null>(null);
  const file = useRef<HTMLInputElement>(null);

  const { data: existing } = useQuery<Offer[]>({ queryKey: [`/api/offers?candidateId=${candidate.id}`], enabled: open, staleTime: 0 });
  const offers = Array.isArray(existing) ? existing : [];
  const live = offers.find((o) => o.status === "sent" || o.status === "accepted");
  const draft = offers.find((o) => o.status === "draft"); // only one open offer per candidate is allowed

  const refresh = () => { queryClient.invalidateQueries({ queryKey: [`/api/offers?candidateId=${candidate.id}`] }); refreshCandidates(candidate.id); };

  const withdraw = useMutation({
    mutationFn: (id: string) => apiJson("POST", `/api/offers/${id}/withdraw`, {}),
    onSuccess: () => { refresh(); toast({ title: "Offer withdrawn" }); },
    onError: (e: Error) => toast({ title: "Could not withdraw the offer", description: e.message, variant: "destructive" }),
  });

  const discard = useMutation({
    mutationFn: (id: string) => apiJson("DELETE", `/api/offers/${id}`),
    onSuccess: () => { refresh(); toast({ title: "Draft discarded" }); },
    onError: (e: Error) => toast({ title: "Could not discard the draft", description: e.message, variant: "destructive" }),
  });

  const send = useMutation({
    mutationFn: async () => {
      if (!offerType.trim()) throw new Error("Offer type is required");
      let amt: number | null = null;
      if (amount.trim()) {
        if (/,\d{1,2}$/.test(amount.trim())) throw new Error("Use a dot for decimals, for example 85000.50");
        amt = Number(amount.replace(/,/g, ""));
        if (!Number.isFinite(amt) || amt < 0 || Math.round(amt * 100) / 100 !== amt) throw new Error("Compensation must be a number with at most 2 decimals");
        if (!/^[A-Za-z]{3}$/.test(currency)) throw new Error("Currency must be a 3-letter code such as USD");
      } else if (!compNotes.trim()) throw new Error("Enter the compensation amount or describe it in the notes");
      const days = Number(validDays);
      if (!Number.isInteger(days) || days < 1 || days > 30) throw new Error("The offer can stay open for 1 to 30 days");
      const pdf = file.current?.files?.[0];
      if (pdf && pdf.size > 5 * 1024 * 1024) throw new Error("The contract must be smaller than 5 MB");

      const created = await apiJson<Offer>("POST", "/api/offers", {
        candidateId: candidate.id, offerType: offerType.trim(),
        compensationAmount: amt, compensationCurrency: amt !== null ? currency.toUpperCase() : null, compensationPeriod: amt !== null ? period : null,
        compensationNotes: compNotes.trim() || null, startDate: startDate || null, notes: notes.trim() || null,
      });
      try {
        if (pdf) { const body = new FormData(); body.append("contract", pdf); await apiRequest("POST", `/api/offers/${created.id}/contract`, body); }
        return await apiJson<{ acceptanceUrl: string; emailStatus: string }>("POST", `/api/offers/${created.id}/send`, { validDays: days, sendEmail });
      } catch (e) {
        await apiJson("DELETE", `/api/offers/${created.id}`).catch((x) => console.error("could not remove the unsent draft offer", x?.message)); // do not leave a half-made draft behind
        throw e;
      }
    },
    onSuccess: (r) => {
      refresh();
      toast({ title: "Offer sent", description: `${candidate.name}.${emailNote(r.emailStatus, candidate.name)}` });
      if (r.emailStatus !== "queued") setLink(r.acceptanceUrl); // no email went out: the staff member passes the link on
      else onOpenChange(false);
    },
    onError: (e: Error) => toast({ title: "Could not send the offer", description: e.message, variant: "destructive" }),
  });

  return (
    <>
      <Dialog open={open && !link} onOpenChange={onOpenChange}>
        <DialogContent className="sm:max-w-lg max-h-[92vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Send Offer</DialogTitle>
            <DialogDescription>Create and send an offer to {candidate.name}{candidate.job ? ` for the ${candidate.job.title} position` : ""}.</DialogDescription>
          </DialogHeader>

          {offers.length > 0 && (
            <div className="rounded-md border p-3 space-y-2">
              <h4 className="text-sm font-medium">Earlier offers</h4>
              {offers.map((o) => (
                <div key={o.id} className="flex items-center justify-between text-sm gap-2">
                  <span>{o.offerType} · {new Date(o.createdAt).toLocaleDateString()}</span>
                  <span className="flex items-center gap-2"><Badge variant="outline">{o.status}</Badge>
                    {o.status === "draft" && <Button size="sm" variant="outline" disabled={discard.isPending} onClick={() => discard.mutate(o.id)}>Discard draft</Button>}
                    {(o.status === "sent" || (o.status === "expired" && candidate.status === "offer_sent")) && <Button size="sm" variant="outline" disabled={withdraw.isPending} onClick={() => { if (window.confirm("Withdraw this offer? The candidate's link stops working.")) withdraw.mutate(o.id); }}>Withdraw</Button>}</span>
                </div>
              ))}
            </div>
          )}

          {live || draft ? <p className="text-sm text-slate-600 py-2">{live?.status === "accepted" ? "This candidate has accepted an offer." : live ? "An offer is already open. Withdraw it first if you want to send a different one." : "An unsent draft offer exists. Discard it above, then create a new one."}</p> : (
            <div className="space-y-4 py-2">
              <div className="space-y-2"><Label htmlFor="of-type">Offer type</Label>
                <Select value={offerType} onValueChange={setOfferType}><SelectTrigger id="of-type"><SelectValue /></SelectTrigger>
                  <SelectContent>{["Full-time", "Part-time", "Contract", "Internship"].map((t) => <SelectItem key={t} value={t}>{t}</SelectItem>)}</SelectContent></Select></div>
              <div className="grid grid-cols-3 gap-2">
                <div className="space-y-2 col-span-2"><Label htmlFor="of-amt">Compensation</Label><Input id="of-amt" inputMode="decimal" placeholder="e.g. 85000" value={amount} onChange={(e) => setAmount(e.target.value)} /></div>
                <div className="space-y-2"><Label htmlFor="of-cur">Currency</Label><Input id="of-cur" maxLength={3} value={currency} onChange={(e) => setCurrency(e.target.value.toUpperCase())} /></div>
              </div>
              <div className="space-y-2"><Label htmlFor="of-per">Paid</Label>
                <Select value={period} onValueChange={setPeriod}><SelectTrigger id="of-per"><SelectValue /></SelectTrigger>
                  <SelectContent>{PERIODS.map(([v, l]) => <SelectItem key={v} value={v}>{l}</SelectItem>)}</SelectContent></Select></div>
              <div className="space-y-2"><Label htmlFor="of-cn">Compensation details (bonus, benefits...)</Label><Textarea id="of-cn" rows={2} maxLength={5000} value={compNotes} onChange={(e) => setCompNotes(e.target.value)} /></div>
              <div className="space-y-2"><Label htmlFor="of-start">Start date</Label><Input id="of-start" type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} /></div>
              <div className="space-y-2"><Label htmlFor="of-notes">Internal notes (not shown to the candidate)</Label><Textarea id="of-notes" rows={2} maxLength={20000} value={notes} onChange={(e) => setNotes(e.target.value)} /></div>
              <div className="space-y-2"><Label htmlFor="of-pdf">Contract (PDF, optional)</Label><Input id="of-pdf" ref={file} type="file" accept="application/pdf,.pdf" className="py-1.5" /></div>
              <div className="flex items-center gap-3">
                <div className="space-y-2"><Label htmlFor="of-days">Open for (days)</Label><Input id="of-days" className="w-24" inputMode="numeric" value={validDays} onChange={(e) => setValidDays(e.target.value)} /></div>
                <label className="flex items-center gap-2 text-sm mt-6"><input type="checkbox" checked={sendEmail} onChange={(e) => setSendEmail(e.target.checked)} />Email the offer link to {candidate.email} (from your Gmail)</label>
              </div>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => onOpenChange(false)}>Close</Button>
            {!live && !draft && <Button onClick={() => send.mutate()} disabled={send.isPending}>{send.isPending ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" />Sending...</> : "Send Offer"}</Button>}
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <BookingLinkDialog link={link} onClose={() => { setLink(null); onOpenChange(false); }} title="Send this offer link yourself"
        description="The offer is saved, but no email went out. This secret link lets the candidate view and answer the offer. Share it only with them." />
    </>
  );
}
