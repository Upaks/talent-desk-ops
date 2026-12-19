import { useRef, useState } from "react";
import { usePageScroll } from "@/hooks/use-page-scroll";
import { useRoute } from "wouter";
import { useQuery, useMutation } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Loader2, CheckCircle2, XCircle, Calendar, FileText, DollarSign, Briefcase, Clock } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { apiJson, queryClient } from "@/lib/queryClient";
import { useNoReferrer } from "@/lib/use-no-referrer";

interface PublicOffer {
  status: "sent" | "accepted" | "declined" | "expired" | "withdrawn" | string;
  company: string;
  jobTitle: string | null;
  candidateName: string;
  offerType: string;
  compensation: { amount: string | null; currency: string | null; period: string | null; notes: string | null };
  startDate: string | null;
  expiresAt: string;
  hasContract: boolean;
}

const PERIOD: Record<string, string> = { hour: "per hour", day: "per day", month: "per month", year: "per year", one_time: "one-time" };
const money = (c: PublicOffer["compensation"]) => {
  if (c.amount == null) return c.notes ?? "To be discussed";
  let n = Number(c.amount).toLocaleString(undefined, { maximumFractionDigits: 2 });
  try { if (c.currency) n = new Intl.NumberFormat(undefined, { style: "currency", currency: c.currency }).format(Number(c.amount)); } catch { n = `${c.currency ?? ""} ${n}`; }
  return `${n}${c.period ? ` ${PERIOD[c.period] ?? ""}` : ""}`;
};

const Shell = ({ children }: { children: React.ReactNode }) => (
  <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4"><Card className="w-full max-w-md"><CardContent className="pt-6 text-center">{children}</CardContent></Card></div>
);

export default function AcceptOfferPage() {
  usePageScroll();
  useNoReferrer();
  const [, params] = useRoute("/accept-offer/:token");
  const token = params?.token && /^[0-9a-f]{64}$/.test(params.token) ? params.token : null;
  const { toast } = useToast();
  const [answered, setAnswered] = useState<"accept" | "decline" | null>(null);
  const [confirm, setConfirm] = useState<"accept" | "decline" | null>(null);

  const { data: offer, isLoading } = useQuery<PublicOffer>({ queryKey: [`/api/public/offers/${token}`], enabled: !!token });

  const respond = useMutation({
    mutationFn: (action: "accept" | "decline") => apiJson("POST", `/api/public/offers/${token}/respond`, { action }),
    onSuccess: (_d, action) => { setAnswered(action); setConfirm(null); },
    onError: (e: Error) => { setConfirm(null); queryClient.invalidateQueries({ queryKey: [`/api/public/offers/${token}`] }); /* show the real state (answered, expired...) */ toast({ title: "That did not work", description: e.message, variant: "destructive" }); },
  });
  const tab = useRef<Window | null>(null); // opened inside the click so pop-up blockers allow it
  const contract = useMutation({
    mutationFn: () => apiJson<{ url: string }>("GET", `/api/public/offers/${token}/contract`),
    onSuccess: (r) => { if (/^https:\/\//i.test(r.url) && tab.current) { tab.current.opener = null; tab.current.location.href = r.url; } else tab.current?.close(); },
    onError: (e: Error) => { tab.current?.close(); toast({ title: "The contract could not be opened", description: e.message, variant: "destructive" }); },
  });

  if (!token) return <Shell><XCircle className="h-12 w-12 text-destructive mx-auto mb-4" /><h2 className="text-xl font-semibold mb-2">Offer not found</h2><p className="text-slate-600">This offer link is not valid.</p></Shell>;
  if (isLoading) return <Shell><Loader2 className="h-8 w-8 animate-spin text-primary mx-auto mb-4" /><p className="text-slate-600">Loading your offer...</p></Shell>;
  if (!offer) return <Shell><XCircle className="h-12 w-12 text-destructive mx-auto mb-4" /><h2 className="text-xl font-semibold mb-2">Offer not found</h2><p className="text-slate-600">This offer link is not valid or no longer available.</p></Shell>;

  const state = answered === "accept" ? "accepted" : answered === "decline" ? "declined" : offer.status;
  if (state === "accepted") return <Shell><CheckCircle2 className="h-12 w-12 text-green-600 mx-auto mb-4" /><h2 className="text-xl font-semibold mb-2">Offer accepted</h2><p className="text-slate-600">Congratulations! {offer.company} will be in touch with the next steps.</p></Shell>;
  if (state === "declined") return <Shell><XCircle className="h-12 w-12 text-slate-400 mx-auto mb-4" /><h2 className="text-xl font-semibold mb-2">Offer declined</h2><p className="text-slate-600">Thank you for letting us know. We wish you the best.</p></Shell>;
  if (state === "expired" || state === "withdrawn") return <Shell><Clock className="h-12 w-12 text-slate-400 mx-auto mb-4" /><h2 className="text-xl font-semibold mb-2">{state === "expired" ? "This offer has expired or was withdrawn" : "This offer is no longer available"}</h2><p className="text-slate-600">Please contact {offer.company} if you have questions.</p></Shell>;

  return (
    <div className="min-h-screen bg-slate-50 py-12 px-4">
      <div className="max-w-2xl mx-auto">
        <Card>
          <CardHeader>
            <CardTitle className="text-2xl">Job offer from {offer.company}</CardTitle>
            <CardDescription>{offer.candidateName}, we're excited to extend this offer to you.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-6">
            {offer.jobTitle && <h3 className="text-lg font-semibold text-slate-900">{offer.jobTitle}</h3>}
            <div className="space-y-4">
              <div className="flex items-start gap-3"><Briefcase className="h-5 w-5 text-slate-400 mt-0.5" /><div><p className="text-sm font-medium text-slate-500">Offer type</p><p className="text-slate-900">{offer.offerType}</p></div></div>
              <div className="flex items-start gap-3"><DollarSign className="h-5 w-5 text-slate-400 mt-0.5" /><div><p className="text-sm font-medium text-slate-500">Compensation</p><p className="text-slate-900">{money(offer.compensation)}</p>
                {offer.compensation.amount != null && offer.compensation.notes && <p className="text-sm text-slate-600 whitespace-pre-wrap mt-1">{offer.compensation.notes}</p>}</div></div>
              {offer.startDate && <div className="flex items-start gap-3"><Calendar className="h-5 w-5 text-slate-400 mt-0.5" /><div><p className="text-sm font-medium text-slate-500">Start date</p><p className="text-slate-900">{new Date(offer.startDate + "T00:00:00").toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric" })}</p></div></div>}
              {offer.hasContract && <div className="flex items-start gap-3"><FileText className="h-5 w-5 text-slate-400 mt-0.5" /><div><p className="text-sm font-medium text-slate-500">Contract</p>
                <button className="text-primary hover:underline" onClick={() => { tab.current = window.open("", "_blank"); contract.mutate(); }} disabled={contract.isPending}>{contract.isPending ? "Opening..." : "View contract (PDF)"}</button></div></div>}
              <p className="text-xs text-slate-500">This offer is open until {new Date(offer.expiresAt).toLocaleString()}.</p>
            </div>
            <div className="flex gap-4 pt-4 border-t">
              <Button className="flex-1" size="lg" onClick={() => setConfirm("accept")} disabled={respond.isPending}><CheckCircle2 className="mr-2 h-4 w-4" />Accept offer</Button>
              <Button className="flex-1" size="lg" variant="outline" onClick={() => setConfirm("decline")} disabled={respond.isPending}><XCircle className="mr-2 h-4 w-4" />Decline</Button>
            </div>
          </CardContent>
        </Card>
      </div>
      <Dialog open={!!confirm} onOpenChange={(o) => { if (!o && !respond.isPending) setConfirm(null); }}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>{confirm === "accept" ? "Accept this offer?" : "Decline this offer?"}</DialogTitle>
            <DialogDescription>Your answer is final and cannot be changed afterwards.</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirm(null)} disabled={respond.isPending}>Go back</Button>
            <Button variant={confirm === "decline" ? "destructive" : "default"} disabled={respond.isPending} onClick={() => confirm && respond.mutate(confirm)}>
              {respond.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}{confirm === "accept" ? "Yes, accept" : "Yes, decline"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
