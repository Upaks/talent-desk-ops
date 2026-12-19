import { useState, useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import AppShell from "@/components/layout/app-shell";
import TopBar from "@/components/layout/top-bar";
import { Button } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import OfferForm from "@/components/offers/offer-form";
import CandidateDetailDialog from "@/components/candidates/candidate-detail-dialog";
import InterviewFeedbackDialog from "@/components/interview/interview-feedback-dialog";
import BookingLinkDialog from "@/components/candidates/booking-link-dialog";
import type { Candidate } from "@/types";
import { Loader2 } from "lucide-react";
import { getStatusDisplay, canDecideCandidates } from "@/lib/candidate-status";
import { useCandidateAction } from "@/lib/candidate-actions";
import { useAuth } from "@/hooks/use-auth";

type Tab = "all" | "offers" | "accepted" | "talent_pool" | "rejected";
const TAB_STATUS: Record<Exclude<Tab, "all">, string> = { offers: "offer_sent", accepted: "offer_accepted", talent_pool: "talent_pool", rejected: "rejected" };
const TAB_LABEL: Record<Tab, string> = { all: "All", offers: "Offers Sent", accepted: "Accepted Offers", talent_pool: "Talent Pool", rejected: "Rejected" };

export default function CooReview() {
  const { user } = useAuth();
  const canDecide = canDecideCandidates(user?.role);
  const [tab, setTab] = useState<Tab>("all");
  const [offerFor, setOfferFor] = useState<Candidate | null>(null);
  const [feedbackFor, setFeedbackFor] = useState<Candidate | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [link, setLink] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<{ c: Candidate; action: "talent-pool" | "reject" | "reopen" } | null>(null);

  const { data, isLoading, isError } = useQuery<{ items: Candidate[]; total: number }>({ queryKey: ["/api/candidates?stage=review&limit=200"] });
  const all = data?.items ?? [];
  const shown = useMemo(() => (tab === "all" ? all : all.filter((c) => c.status === TAB_STATUS[tab])), [all, tab]);
  const count = (t: Tab) => (t === "all" ? all.length : all.filter((c) => c.status === TAB_STATUS[t]).length);

  const act = useCandidateAction(() => setConfirm(null), setLink);
  const copy = {
    "talent-pool": { title: "Add to Talent Pool", text: "will be moved to the talent pool and emailed (if your Gmail is connected)." },
    reject: { title: "Reject Candidate", text: "will be rejected and emailed (if your Gmail is connected)." },
    reopen: { title: "Reopen Candidate", text: "will go back to the screening list. No email is sent." },
  };

  return (
    <AppShell>
      <TopBar title="Executive Review - Final Approvals" showNewHiringButton={false} />
      <div className="px-4 sm:px-6 lg:px-8 py-6 bg-slate-50">
        {isLoading ? <div className="flex justify-center py-12"><Loader2 className="h-8 w-8 animate-spin text-primary" /></div>
          : isError ? <div className="text-center py-8 text-destructive">The review list could not be loaded. Please refresh the page.</div>
          : all.length === 0 ? <div className="text-center py-8 text-muted-foreground">No candidates pending final review.</div> : (
          <div className="max-w-7xl mx-auto">
            <Tabs value={tab} onValueChange={(v) => setTab(v as Tab)} className="w-full">
              <TabsList className="mb-6">
                {(Object.keys(TAB_LABEL) as Tab[]).map((t) => (
                  <TabsTrigger key={t} value={t}>{TAB_LABEL[t]}{count(t) > 0 && <Badge variant="secondary" className="ml-2">{count(t)}</Badge>}</TabsTrigger>
                ))}
              </TabsList>
            </Tabs>
            {data && data.total > all.length && <p className="text-xs text-slate-500 mb-3">Showing the {all.length} most recent of {data.total}.</p>}
            {shown.length === 0 ? <div className="text-center py-8 text-muted-foreground">No candidates in this category.</div> : (
              <ul className="space-y-4">
                {shown.map((c) => {
                  const st = getStatusDisplay(c.status);
                  const decidable = ["interview_1_completed", "interview_2_completed"].includes(c.status);
                  return (
                    <li key={c.id}>
                      <Card className="overflow-hidden">
                        <CardHeader className="px-6 py-4">
                          <div className="flex flex-wrap items-center justify-between gap-3">
                            <div className="min-w-0">
                              <div className="flex items-center gap-3 mb-1 flex-wrap">
                                <h2 className="text-xl font-medium text-slate-900">{c.name}</h2>
                                <Badge className={`${st.bgColor} ${st.textColor}`}>{st.label}</Badge>
                                {c.matchScore != null && <Badge variant="outline">Match {c.matchScore}%</Badge>}
                              </div>
                              <p className="text-sm text-slate-500">{c.jobTitle || "No job attached"} · {c.email}{c.location ? ` · ${c.location}` : ""}{c.experienceYears != null ? ` · ${c.experienceYears} yrs` : ""}</p>
                            </div>
                            <div className="flex flex-wrap gap-2">
                              <Button variant="outline" size="sm" onClick={() => setOpenId(c.id)}>Full profile</Button>
                              <Button variant="outline" size="sm" onClick={() => setFeedbackFor(c)}>Interview feedback</Button>
                              {canDecide && (decidable || c.status === "talent_pool") && <Button size="sm" onClick={() => setOfferFor(c)}>Send Offer</Button>}
                              {canDecide && ["offer_sent", "offer_accepted"].includes(c.status) && <Button size="sm" variant="outline" onClick={() => setOfferFor(c)}>Offer details</Button>}
                              {canDecide && decidable && <>
                                <Button size="sm" variant="outline" onClick={() => setConfirm({ c, action: "talent-pool" })}>Talent Pool</Button>
                                <Button size="sm" variant="outline" onClick={() => setConfirm({ c, action: "reject" })}>Reject</Button>
                              </>}
                              {canDecide && ["talent_pool", "rejected"].includes(c.status) && <Button size="sm" variant="outline" onClick={() => setConfirm({ c, action: "reopen" })}>Reopen</Button>}
                            </div>
                          </div>
                        </CardHeader>
                      </Card>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        )}
      </div>

      {offerFor && <OfferForm candidate={{ id: offerFor.id, name: offerFor.name, email: offerFor.email, status: offerFor.status, job: offerFor.jobTitle ? { title: offerFor.jobTitle } : null }} open={!!offerFor} onOpenChange={(o) => { if (!o) setOfferFor(null); }} />}
      <CandidateDetailDialog candidateId={openId} isOpen={!!openId} onClose={() => setOpenId(null)} />
      <InterviewFeedbackDialog candidate={feedbackFor} onClose={() => setFeedbackFor(null)} />
      <BookingLinkDialog link={link} onClose={() => setLink(null)} />

      <Dialog open={!!confirm} onOpenChange={(o) => { if (!o) setConfirm(null); }}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>{confirm && copy[confirm.action].title}</DialogTitle>
            <DialogDescription>{confirm && `${confirm.c.name} ${copy[confirm.action].text}`}</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirm(null)} disabled={act.isPending}>Cancel</Button>
            <Button variant={confirm?.action === "reject" ? "destructive" : "default"} disabled={act.isPending}
              onClick={() => confirm && act.mutate({ id: confirm.c.id, name: confirm.c.name, action: confirm.action, sendEmail: confirm.action !== "reopen" })}>
              {act.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Confirm
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </AppShell>
  );
}
