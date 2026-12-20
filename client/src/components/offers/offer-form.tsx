import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { CalendarDays, FileText, Loader2, Mail, Paperclip, Send, X } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import BookingLinkDialog from "@/components/candidates/booking-link-dialog";
import { Avatar } from "@/components/candidates/candidate-ui";
import { Choice, btnDanger, btnOutline, btnPrimary, btnQuiet, dialogCls, dialogDescCls, dialogTitleCls, field, footerCls, hintCls, labelCls } from "@/components/jobs/jobs-ui";
import type { Offer } from "@/types";
import { apiJson, apiRequest, queryClient } from "@/lib/queryClient";
import { refreshCandidates, emailNote } from "@/lib/candidate-actions";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/hooks/use-auth";

const PERIODS = [["year", "per year"], ["month", "per month"], ["day", "per day"], ["hour", "per hour"], ["one_time", "one-time"]] as const;
const TYPES = ["Full-time", "Part-time", "Contract", "Internship"];
const DAY_CHOICES = [3, 7, 14, 30];
const STATUS_WORD: Record<string, string> = { draft: "Draft", sent: "Sent", accepted: "Accepted", declined: "Declined", expired: "Expired", withdrawn: "Withdrawn" };
const statusTone = (s: string) => (s === "accepted" ? "bg-[var(--lp-green)]" : s === "declined" ? "bg-[var(--lp-signal)]" : s === "sent" ? "bg-[var(--lp-amber)]" : "bg-[var(--lp-muted)]");
interface Integration { provider: string; personal: boolean; userId: string | null; status: string; isEnabled: boolean }

const Section = ({ title, children }: { title: string; children: React.ReactNode }) => (
  <section className="border-t border-[var(--lp-line)] pt-5 first:border-t-0 first:pt-0"><h3 className="lp-serif mb-3 text-[22px] leading-none">{title}</h3><div className="space-y-4">{children}</div></section>
);
const Err = ({ id, children }: { id: string; children?: string }) => (children ? <p id={id} role="alert" className="mt-1.5 text-[12.5px] text-[var(--lp-signal)]">{children}</p> : null);
const validLink = (v: string) => { try { const u = new URL(v); return u.protocol === "https:" && !u.username && !u.password && v.length <= 2000 && /^https:\/\/\S+$/i.test(v); } catch { return false; } };
const linkHost = (v: string) => { try { return new URL(v).host; } catch { return ""; } };
const shortDate = (d: Date) => d.toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });

export default function OfferForm({ candidate, open, onOpenChange }: { candidate: { id: string; name: string; email: string; status?: string; job?: { title: string } | null }; open: boolean; onOpenChange: (o: boolean) => void }) {
  const { toast } = useToast();
  const { user } = useAuth();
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
  const [fileName, setFileName] = useState("");
  const [contractMode, setContractMode] = useState<"pdf" | "link">("pdf");
  const [contractLink, setContractLink] = useState("");
  const [attempted, setAttempted] = useState(false);
  const [withdrawing, setWithdrawing] = useState<Offer | null>(null);
  const file = useRef<HTMLInputElement>(null);

  useEffect(() => { if (!open) { setFileName(""); setAttempted(false); setContractMode("pdf"); setContractLink(""); } }, [open]); // the file input goes away with the dialog, so forget its name too
  const { data: existing, isLoading: loadingOffers } = useQuery<Offer[]>({ queryKey: [`/api/offers?candidateId=${candidate.id}`], enabled: open, staleTime: 0 });
  const ints = useQuery<Integration[]>({ queryKey: ["/api/integrations"], enabled: open });
  const gmailOk = (ints.data ?? []).some((i) => i.provider === "gmail" && i.personal && i.userId === user?.id && i.status === "connected" && i.isEnabled);
  const offers = Array.isArray(existing) ? existing : [];
  const live = offers.find((o) => o.status === "sent" || o.status === "accepted");
  const draft = offers.find((o) => o.status === "draft"); // only one open offer per candidate is allowed

  const refresh = () => { queryClient.invalidateQueries({ queryKey: [`/api/offers?candidateId=${candidate.id}`] }); refreshCandidates(candidate.id); };

  const withdraw = useMutation({
    mutationFn: (id: string) => apiJson("POST", `/api/offers/${id}/withdraw`, {}),
    onSuccess: () => { setWithdrawing(null); refresh(); toast({ title: "Offer withdrawn" }); },
    onError: (e: Error) => { setWithdrawing(null); toast({ title: "Could not withdraw the offer", description: e.message, variant: "destructive" }); },
  });

  const discard = useMutation({
    mutationFn: (id: string) => apiJson("DELETE", `/api/offers/${id}`),
    onSuccess: () => { refresh(); toast({ title: "Draft discarded" }); },
    onError: (e: Error) => toast({ title: "Could not discard the draft", description: e.message, variant: "destructive" }),
  });

  /** The same rules as before, gathered so each message can sit next to its field. */
  const check = (): { field: "type" | "amount" | "currency" | "days" | "contract"; message: string }[] => {
    const out: { field: "type" | "amount" | "currency" | "days" | "contract"; message: string }[] = [];
    if (!offerType.trim()) out.push({ field: "type", message: "Offer type is required" });
    if (amount.trim()) {
      if (/,\d{1,2}$/.test(amount.trim())) out.push({ field: "amount", message: "Use a dot for decimals, for example 85000.50" });
      else {
        const amt = Number(amount.replace(/,/g, ""));
        if (!Number.isFinite(amt) || amt < 0 || Math.round(amt * 100) / 100 !== amt) out.push({ field: "amount", message: "Compensation must be a number with at most 2 decimals" });
        else if (!/^[A-Za-z]{3}$/.test(currency)) out.push({ field: "currency", message: "Use a 3-letter currency code such as USD" });
      }
    } else if (!compNotes.trim()) out.push({ field: "amount", message: "Enter the compensation amount or describe it in the details" });
    const days = Number(validDays);
    if (!Number.isInteger(days) || days < 1 || days > 30) out.push({ field: "days", message: "The offer can stay open for 1 to 30 days" });
    const pdf = contractMode === "pdf" ? file.current?.files?.[0] : undefined;
    if (pdf && pdf.size > 5 * 1024 * 1024) out.push({ field: "contract", message: "The contract must be smaller than 5 MB" });
    if (contractMode === "link" && contractLink.trim() && !validLink(contractLink.trim())) out.push({ field: "contract", message: "Use a full https:// link, for example https://docs.google.com/..." });
    return out;
  };
  const errors = attempted ? check() : [];
  const errOf = (f: string) => errors.find((e) => e.field === f)?.message;

  const send = useMutation({
    mutationFn: async () => {
      const bad = check();
      if (bad.length) throw new Error(bad[0].message);
      let amt: number | null = null;
      if (amount.trim()) amt = Number(amount.replace(/,/g, ""));
      const days = Number(validDays);
      const pdf = contractMode === "pdf" ? file.current?.files?.[0] : undefined;
      const link = contractMode === "link" ? contractLink.trim() : "";

      const created = await apiJson<Offer>("POST", "/api/offers", {
        candidateId: candidate.id, offerType: offerType.trim(),
        compensationAmount: amt, compensationCurrency: amt !== null ? currency.toUpperCase() : null, compensationPeriod: amt !== null ? period : null,
        compensationNotes: compNotes.trim() || null, startDate: startDate || null, notes: notes.trim() || null, ...(link ? { contractLink: link } : {}),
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

  const FIELD_ID = { type: "", amount: "of-amt", currency: "of-cur", days: "of-days", contract: contractMode === "link" ? "of-link" : "of-attach" } as const;
  const trySend = () => {
    setAttempted(true);
    const bad = check();
    if (bad.length) {
      toast({ title: "Check the highlighted fields", description: bad[0].message, variant: "destructive" });
      const el = document.getElementById(FIELD_ID[bad[0].field]);
      if (el) { el.focus({ preventScroll: true }); el.scrollIntoView({ block: "center" }); }
      return;
    }
    send.mutate();
  };

  // what the candidate is being offered, in words, as it will be read back to the decision-maker
  const amt = Number(amount.replace(/,/g, ""));
  const amountOk = Number.isFinite(amt) && amt >= 0 && !/,\d{1,2}$/.test(amount.trim());
  const pay = amount.trim() && !amountOk ? "Check the amount" : amount.trim() ? `${currency.toUpperCase()} ${amt.toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: 2 })} ${PERIODS.find(([v]) => v === period)?.[1] ?? ""}`.trim() : compNotes.trim() ? "As described in the details" : "Not set yet";
  const daysN = Number(validDays);
  const until = Number.isInteger(daysN) && daysN >= 1 && daysN <= 30 ? shortDate(new Date(Date.now() + daysN * 86400000)) : "Check the days";
  const first = candidate.name.split(" ")[0] || candidate.name;
  const firstName = first;
  const blocked = !!(live || draft);

  return (
    <>
      <Dialog open={open && !link} onOpenChange={(o) => { if (!send.isPending) onOpenChange(o); }}>
        <DialogContent className={`${dialogCls} sm:max-w-[940px]`}>
          <DialogHeader className="space-y-0 border-b border-[var(--lp-line)] px-6 pb-5 pr-14 pt-6 text-left">
            <div className="flex items-center gap-4">
              <Avatar name={candidate.name} size={48} />
              <div className="min-w-0">
                <DialogTitle className={dialogTitleCls}>Send an offer</DialogTitle>
                <DialogDescription className={`${dialogDescCls} mt-2 truncate`}>{candidate.name}{candidate.job ? ` · ${candidate.job.title}` : ""}</DialogDescription>
              </div>
            </div>
          </DialogHeader>

          <div className="min-h-0 flex-1 overflow-y-auto px-6 py-6">
            <div className={blocked ? "" : "grid gap-x-8 gap-y-6 lg:grid-cols-[minmax(0,1fr)_280px]"}>
              <div className="min-w-0 space-y-6">
                {offers.length > 0 && (
                  <Section title="Offers so far">
                    <ul className="divide-y divide-[var(--lp-line)] rounded-[4px] border border-[var(--lp-line)] bg-[var(--lp-card)]">
                      {offers.map((o) => (
                        <li key={o.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-[14px]">
                          <span className="min-w-0"><span className="font-medium">{o.offerType}</span><span className="text-[var(--lp-muted)]"> · {new Date(o.createdAt).toLocaleDateString()}</span></span>
                          <span className="flex items-center gap-3">
                            <span className="inline-flex items-center gap-2 text-[13px] text-[var(--lp-ink-2)]"><span aria-hidden className={`h-[7px] w-[7px] rounded-full ${statusTone(o.status)}`} />{STATUS_WORD[o.status] ?? o.status}</span>
                            {o.status === "draft" && <button type="button" className={btnOutline} disabled={discard.isPending} onClick={() => discard.mutate(o.id)}>Discard draft</button>}
                            {(o.status === "sent" || (o.status === "expired" && candidate.status === "offer_sent")) && <button type="button" className={btnOutline} disabled={withdraw.isPending} onClick={() => setWithdrawing(o)}>Withdraw</button>}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </Section>
                )}

                {blocked ? (
                  <p className="rounded-[4px] border border-[var(--lp-line)] bg-[var(--lp-card)] px-4 py-3.5 text-[14px] leading-relaxed text-[var(--lp-ink-2)]">
                    {live?.status === "accepted" ? `${first} has accepted an offer.` : live ? "An offer is already open. Withdraw it first if you want to send a different one." : "An unsent draft offer exists. Discard it above, then create a new one."}
                  </p>
                ) : (
                  <>
                    <Section title="The role">
                      <Choice legend="Offer type" name="offer-type" value={offerType} onChange={setOfferType} cols="grid-cols-2 sm:grid-cols-4" options={TYPES.map((t) => ({ value: t, name: t }))} />
                    </Section>

                    <Section title="Pay">
                      <div className="grid grid-cols-[minmax(0,1fr)_5rem_minmax(0,9rem)] gap-3 max-sm:grid-cols-[minmax(0,1fr)_5rem]">
                        <div>
                          <label htmlFor="of-amt" className={labelCls}>Compensation</label>
                          <input id="of-amt" inputMode="decimal" placeholder="e.g. 85000" value={amount} onChange={(e) => setAmount(e.target.value)} aria-invalid={!!errOf("amount")} aria-describedby={errOf("amount") ? "of-amt-err" : undefined} className={field} />
                        </div>
                        <div>
                          <label htmlFor="of-cur" className={labelCls}>Currency</label>
                          <input id="of-cur" maxLength={3} value={currency} onChange={(e) => setCurrency(e.target.value.toUpperCase())} aria-invalid={!!errOf("currency")} aria-describedby={errOf("currency") ? "of-cur-err" : undefined} className={`${field} lp-mono uppercase`} />
                        </div>
                        <div className="max-sm:col-span-2">
                          <label htmlFor="of-per" className={labelCls}>Paid</label>
                          <select id="of-per" value={period} onChange={(e) => setPeriod(e.target.value)} className={field}>{PERIODS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
                        </div>
                      </div>
                      <Err id="of-amt-err">{errOf("amount")}</Err><Err id="of-cur-err">{errOf("currency")}</Err>
                      <div>
                        <label htmlFor="of-cn" className={labelCls}>Pay details <span className="font-normal text-[var(--lp-muted)]">(bonus, benefits)</span></label>
                        <textarea id="of-cn" rows={2} maxLength={5000} value={compNotes} onChange={(e) => setCompNotes(e.target.value)} className={`${field} h-auto py-2.5 leading-relaxed`} />
                        <p className={hintCls}>Add an amount, or describe the pay here. One of the two is needed.</p>
                      </div>
                    </Section>

                    <Section title="Timing">
                      <div className="grid gap-4 sm:grid-cols-2">
                        <div>
                          <label htmlFor="of-start" className={labelCls}>Start date <span className="font-normal text-[var(--lp-muted)]">(optional)</span></label>
                          <input id="of-start" type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} className={field} />
                        </div>
                        <div>
                          <label htmlFor="of-days" className={labelCls}>Open for</label>
                          <div className="flex flex-wrap items-center gap-2">
                            <input id="of-days" inputMode="numeric" value={validDays} onChange={(e) => setValidDays(e.target.value)} aria-invalid={!!errOf("days")} aria-describedby={errOf("days") ? "of-days-err" : undefined} className={`${field} !w-20 shrink-0 text-center`} />
                            <span className="text-[14px] text-[var(--lp-muted)]">days</span>
                            <span className="flex gap-1 sm:ml-auto">{DAY_CHOICES.map((d) => <button key={d} type="button" aria-pressed={validDays === String(d)} onClick={() => setValidDays(String(d))} className={`lp-focus h-9 min-w-9 rounded-[3px] border px-2 text-[13px] ${validDays === String(d) ? "border-[var(--lp-green)] bg-[var(--lp-green-soft)] font-medium text-[var(--lp-green)]" : "border-[var(--lp-line-strong)] bg-[var(--lp-card)] text-[var(--lp-ink-2)] hover:border-[var(--lp-ink)]"}`}>{d}</button>)}</span>
                          </div>
                          <Err id="of-days-err">{errOf("days")}</Err>
                        </div>
                      </div>
                    </Section>

                    <Section title="Contract and notes">
                      <div className="relative">
                        <Choice legend="Contract (optional)" name="contract-mode" value={contractMode} onChange={(v) => { setContractMode(v as "pdf" | "link"); setFileName(""); setContractLink(""); if (file.current) file.current.value = ""; }} cols="grid-cols-2"
                          options={[{ value: "pdf", name: "Upload a PDF", hint: "Up to 5 MB" }, { value: "link", name: "Add a signing link", hint: "Google Docs, DocuSign and similar" }]} />
                        <div className="mt-3">
                          {contractMode === "pdf" ? (
                            <>
                        <input ref={file} id="of-pdf" type="file" accept="application/pdf,.pdf" aria-label="Contract PDF" aria-invalid={!!errOf("contract")} aria-describedby={errOf("contract") ? "of-pdf-err" : undefined} tabIndex={-1} className="sr-only" onChange={(e) => setFileName(e.target.files?.[0]?.name ?? "")} />
                        {fileName ? (
                          <div className="flex items-center gap-3 rounded-[3px] border border-[var(--lp-line-strong)] bg-[var(--lp-card)] px-3 py-2.5">
                            <FileText aria-hidden className="h-4 w-4 shrink-0 text-[var(--lp-green)]" /><span className="min-w-0 flex-1 truncate text-[14px]">{fileName}</span>
                            <button type="button" aria-label="Remove the contract" onClick={() => { if (file.current) file.current.value = ""; setFileName(""); window.setTimeout(() => document.getElementById("of-attach")?.focus({ preventScroll: true }), 0); }} className="lp-focus grid h-7 w-7 place-items-center rounded-[3px] text-[var(--lp-muted)] hover:bg-[rgba(22,20,15,0.07)]"><X aria-hidden className="h-4 w-4" /></button>
                          </div>
                        ) : (
                          <button type="button" id="of-attach" onClick={() => file.current?.click()} className="lp-focus flex w-full cursor-pointer text-left items-center gap-2 rounded-[3px] border border-dashed border-[var(--lp-line-strong)] bg-[var(--lp-card)] px-3 py-3 text-[14px] text-[var(--lp-ink-2)] hover:border-[var(--lp-green)] "><Paperclip aria-hidden className="h-4 w-4" />Attach a contract</button>
                        )}
                            </>
                          ) : (
                            <>
                              <label htmlFor="of-link" className={labelCls}>Link to the contract</label>
                              <input id="of-link" type="url" inputMode="url" autoComplete="off" placeholder="https://" value={contractLink} onChange={(e) => setContractLink(e.target.value)} aria-invalid={!!errOf("contract")} aria-describedby={errOf("contract") ? "of-pdf-err of-link-hint" : "of-link-hint"} className={field} />
                              <p id="of-link-hint" className={hintCls}>{firstName} opens it from the offer page and signs on that site, then comes back to accept here. HireOS cannot see whether it was signed.</p>
                            </>
                          )}
                          <Err id="of-pdf-err">{errOf("contract")}</Err>
                        </div>
                      </div>
                      <div>
                        <label htmlFor="of-notes" className={labelCls}>Internal notes <span className="font-normal text-[var(--lp-muted)]">(never shown to the candidate)</span></label>
                        <textarea id="of-notes" rows={2} maxLength={20000} value={notes} onChange={(e) => setNotes(e.target.value)} className={`${field} h-auto py-2.5 leading-relaxed`} />
                      </div>
                    </Section>
                  </>
                )}
              </div>

              {!blocked && (
                <aside aria-label="Offer summary" className="lg:sticky lg:top-0 lg:self-start">
                  <div className="rounded-[4px] border border-[var(--lp-line-strong)] bg-[var(--lp-card)] px-4 py-4">
                    <h3 className="lp-serif text-[22px] leading-none">Before you send</h3>
                    <dl className="mt-4 space-y-3 text-[14px]">
                      <div><dt className="text-[12px] text-[var(--lp-muted)]">To</dt><dd className="break-words font-medium">{candidate.name}</dd></div>
                      <div><dt className="text-[12px] text-[var(--lp-muted)]">Offer</dt><dd>{offerType}{candidate.job ? `, ${candidate.job.title}` : ""}</dd></div>
                      <div><dt className="text-[12px] text-[var(--lp-muted)]">Pay</dt><dd className={pay === "Not set yet" ? "text-[var(--lp-muted)]" : pay === "Check the amount" ? "text-[var(--lp-signal)]" : "font-medium"}>{pay}</dd></div>
                      <div><dt className="flex items-center gap-1 text-[12px] text-[var(--lp-muted)]"><CalendarDays aria-hidden className="h-3.5 w-3.5" />Start</dt><dd>{startDate ? shortDate(new Date(`${startDate}T00:00:00`)) : <span className="text-[var(--lp-muted)]">Not set</span>}</dd></div>
                      <div><dt className="text-[12px] text-[var(--lp-muted)]">Answer needed by</dt><dd>{until}</dd></div>
                      <div><dt className="text-[12px] text-[var(--lp-muted)]">Contract</dt><dd className="break-words">{contractMode === "link" ? (contractLink.trim() && validLink(contractLink.trim()) ? `Link to ${linkHost(contractLink.trim())}` : <span className="text-[var(--lp-muted)]">None attached</span>) : fileName || <span className="text-[var(--lp-muted)]">None attached</span>}</dd></div>
                    </dl>
                    <label className="mt-5 flex cursor-pointer items-start gap-2.5 border-t border-[var(--lp-line)] pt-4 text-[13.5px] leading-snug">
                      <input type="checkbox" checked={sendEmail} onChange={(e) => setSendEmail(e.target.checked)} className="mt-[3px] h-4 w-4 accent-[var(--lp-green)]" />
                      <span><span className="flex items-center gap-1.5 font-medium"><Mail aria-hidden className="h-3.5 w-3.5" />Email the offer link</span><span className="block text-[var(--lp-muted)]">to {candidate.email}, from your Gmail</span></span>
                    </label>
                    {sendEmail && ints.isSuccess && !gmailOk && <p className="mt-2 text-[12.5px] leading-relaxed text-[var(--lp-amber)]">Your Gmail is not connected, so no email will go out. You will get a private link to pass on yourself.</p>}
                    {!sendEmail && <p className="mt-2 text-[12.5px] leading-relaxed text-[var(--lp-muted)]">No email. You will get a private link to pass on yourself.</p>}
                  </div>
                </aside>
              )}
            </div>
          </div>

          <div className={footerCls}>
            <button type="button" onClick={() => onOpenChange(false)} disabled={send.isPending} className={btnQuiet}>{blocked ? "Close" : "Cancel"}</button>
            {!blocked && <button type="button" onClick={trySend} disabled={send.isPending || loadingOffers} className={btnPrimary}>{send.isPending ? <><Loader2 aria-hidden className="h-4 w-4 animate-spin" />Sending…</> : <><Send aria-hidden className="h-4 w-4" />Send offer to {first}</>}</button>}
          </div>
        </DialogContent>
      </Dialog>

      <AlertDialog open={!!withdrawing} onOpenChange={(o) => { if (!o && !withdraw.isPending) setWithdrawing(null); }}>
        <AlertDialogContent className="lp-root rounded-[6px] border-[var(--lp-line-strong)] bg-[var(--lp-card)] text-[var(--lp-ink)]">
          <AlertDialogHeader>
            <AlertDialogTitle className="lp-serif text-[26px] font-normal leading-tight">Withdraw this offer?</AlertDialogTitle>
            <AlertDialogDescription className="text-[14px] leading-relaxed text-[var(--lp-muted)]">The link {first} was given stops working straight away. You can send a different offer afterwards.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={withdraw.isPending} className={btnOutline}>Keep the offer</AlertDialogCancel>
            <AlertDialogAction disabled={withdraw.isPending} className={btnDanger} onClick={(e) => { e.preventDefault(); if (withdrawing) withdraw.mutate(withdrawing.id); }}>{withdraw.isPending ? <Loader2 aria-hidden className="h-4 w-4 animate-spin" /> : null}Withdraw offer</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <BookingLinkDialog link={link} onClose={() => { setLink(null); onOpenChange(false); }} title="Send this offer link yourself"
        description="The offer is saved, but no email went out. This secret link lets the candidate view and answer the offer. Share it only with them." />
    </>
  );
}
