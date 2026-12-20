import { useEffect, useRef, useState } from "react";
import { useRoute } from "wouter";
import { useQuery, useMutation } from "@tanstack/react-query";
import { ArrowUpRight, CheckCircle2, Clock, FileText, Loader2, SearchX, XCircle } from "lucide-react";
import { usePageScroll } from "@/hooks/use-page-scroll";
import { apiJson, queryClient } from "@/lib/queryClient";
import { useNoReferrer } from "@/lib/use-no-referrer";
import { btnDanger, btnOutline, btnPrimary, btnQuiet } from "@/components/jobs/jobs-ui";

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
  contractLink?: string | null;
}

const PERIOD: Record<string, string> = { hour: "per hour", day: "per day", month: "per month", year: "per year", one_time: "one-time" };
const TYPE: Record<string, string> = { full_time: "Full-time", part_time: "Part-time", contract: "Contract", internship: "Internship", freelance: "Freelance" };
const typeLabel = (t: string) => TYPE[t] ?? t.replace(/[_-]+/g, " ").replace(/^./, (c) => c.toUpperCase());

/** The amount as one big figure, and the period (if any) as small text beside it. */
function pay(c: PublicOffer["compensation"]): { figure: string; period: string | null } {
  if (c.amount == null || c.amount === "" || Number.isNaN(Number(c.amount))) return { figure: c.notes?.trim() || "To be discussed", period: null };
  let figure = Number(c.amount).toLocaleString(undefined, { maximumFractionDigits: 2 });
  try { if (c.currency) figure = new Intl.NumberFormat(undefined, { style: "currency", currency: c.currency, maximumFractionDigits: 2 }).format(Number(c.amount)); }
  catch { figure = `${c.currency ?? ""} ${figure}`.trim(); }
  return { figure, period: c.period ? PERIOD[c.period] ?? null : null };
}
/** A calendar day (start date): read only the Y-M-D so no time zone can shift it. */
const dayOnly = (d: string | null | undefined) => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(d ?? ""); if (!m) return null; const x = new Date(+m[1], +m[2] - 1, +m[3]); return Number.isNaN(x.getTime()) ? null : x.toLocaleDateString(undefined, { weekday: "long", year: "numeric", month: "long", day: "numeric" }); };
/** A moment in time (the answer-by deadline), shown with the time and the reader’s time zone. */
const moment = (iso: string) => { const x = new Date(String(iso).replace(" ", "T")); return Number.isNaN(x.getTime()) ? null : x.toLocaleString(undefined, { weekday: "long", year: "numeric", month: "long", day: "numeric", hour: "numeric", minute: "2-digit", timeZoneName: "short" }); };
const hostOf = (u: string) => { try { return new URL(u).hostname.replace(/^www\./, ""); } catch { return "another site"; } };

function timeLeft(iso: string): { text: string; urgent: boolean } {
  const ms = new Date(String(iso).replace(" ", "T")).getTime() - Date.now();
  if (!Number.isFinite(ms)) return { text: "", urgent: false };
  if (ms <= 0) return { text: "closing now", urgent: true };
  const h = Math.floor(ms / 3_600_000), d = Math.floor(h / 24);
  if (h < 1) return { text: "less than an hour left", urgent: true };
  if (h < 24) return { text: `${h} hour${h === 1 ? "" : "s"} left`, urgent: true };
  if (d < 3) return { text: `${d} day${d === 1 ? "" : "s"} left`, urgent: true };
  return { text: `${d} days left`, urgent: false };
}

/** Page frame: warm paper, one centred column, the company name as the letterhead. */
function Frame({ company, children }: { company?: string; children: React.ReactNode }) {
  return (
    <div className="lp-root min-h-screen bg-[var(--lp-paper)] text-[var(--lp-ink)]">
      <main className="mx-auto w-full max-w-[680px] px-4 pb-16 pt-8 sm:px-6 sm:pt-14">
        {company && <p className="lp-serif mb-5 text-[22px] text-[var(--lp-ink-2)]">{company}</p>}
        {children}
        <p className="mt-8 text-center text-[12px] text-[var(--lp-muted)]">This page is private to you. Please don't forward the link.</p>
      </main>
    </div>
  );
}

function Notice({ icon, tone, title, children, company }: { icon: React.ReactNode; tone: "green" | "muted" | "signal"; title: string; children: React.ReactNode; company?: string }) {
  const c = tone === "green" ? "text-[var(--lp-green)]" : tone === "signal" ? "text-[var(--lp-signal)]" : "text-[var(--lp-muted)]";
  return (
    <Frame company={company}>
      <div className="rounded-[4px] border border-[var(--lp-line)] bg-[var(--lp-card)] px-6 py-10 text-center sm:px-10">
        <div aria-hidden className={`mx-auto mb-4 flex h-12 w-12 items-center justify-center ${c}`}>{icon}</div>
        <h1 ref={(el) => el?.focus()} tabIndex={-1} className="lp-serif text-[32px] leading-[1.1] outline-none">{title}</h1>
        <div className="mx-auto mt-3 max-w-[44ch] text-[15px] leading-relaxed text-[var(--lp-ink-2)]">{children}</div>
      </div>
    </Frame>
  );
}

export default function AcceptOfferPage() {
  usePageScroll();
  useNoReferrer();
  const [, params] = useRoute("/accept-offer/:token");
  const token = params?.token && /^[0-9a-f]{64}$/.test(params.token) ? params.token : null;
  const [answered, setAnswered] = useState<"accept" | "decline" | null>(null);
  const [confirm, setConfirm] = useState<"accept" | "decline" | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const confirmRef = useRef<HTMLDivElement>(null);
  const askBtn = useRef<HTMLButtonElement>(null);
  const declineBtn = useRef<HTMLButtonElement>(null);
  const lastAsked = useRef<"accept" | "decline">("accept");
  useEffect(() => { if (confirm) { lastAsked.current = confirm; confirmRef.current?.focus(); } }, [confirm]);
  useEffect(() => {
    const m = document.createElement("meta"); m.name = "robots"; m.content = "noindex, nofollow"; document.head.appendChild(m);
    return () => { m.remove(); };
  }, []);

  const { data: offer, isLoading, isError, error, refetch, isFetching } = useQuery<PublicOffer>({ queryKey: [`/api/public/offers/${token}`], enabled: !!token });
  useEffect(() => { if (offer?.company) { const t = document.title; document.title = `Your offer from ${offer.company}`; return () => { document.title = t; }; } }, [offer?.company]);

  const respond = useMutation({
    mutationFn: (action: "accept" | "decline") => apiJson("POST", `/api/public/offers/${token}/respond`, { action }),
    onSuccess: (_d, action) => { setFailure(null); setAnswered(action); setConfirm(null); },
    onError: (e: Error) => { setConfirm(null); setFailure((e as { status?: number }).status ? e.message : "We couldn't reach the server. Check your connection and try again."); queryClient.invalidateQueries({ queryKey: [`/api/public/offers/${token}`] }); /* shows the real state if it was answered or has expired */ },
  });
  const tab = useRef<Window | null>(null); // opened inside the click so pop-up blockers allow it
  const [contractError, setContractError] = useState<string | null>(null);
  const contract = useMutation({
    mutationFn: () => apiJson<{ url: string }>("GET", `/api/public/offers/${token}/contract`),
    onSuccess: (r) => { if (/^https:\/\//i.test(r.url) && tab.current) { tab.current.opener = null; tab.current.location.href = r.url; } else tab.current?.close(); },
    onError: (e: Error) => { tab.current?.close(); setContractError(e.message || "The contract could not be opened. Please try again."); },
  });

  if (!token) return <Notice icon={<SearchX className="h-10 w-10" />} tone="muted" title="We can't find this offer">The link looks incomplete or isn't valid. Open it again from the email you were sent, or ask the company to send a new one.</Notice>;
  if (isLoading) return (
    <Frame><div role="status" aria-live="polite" className="flex items-center justify-center gap-3 rounded-[4px] border border-[var(--lp-line)] bg-[var(--lp-card)] px-6 py-16 text-[15px] text-[var(--lp-ink-2)]"><Loader2 aria-hidden className="h-5 w-5 animate-spin" />Opening your offer…</div></Frame>
  );
  if (!offer && isError && (error as { status?: number })?.status !== 404) return (
    <Notice icon={<Clock className="h-10 w-10" />} tone="muted" title="We couldn't load your offer">
      <p>This is probably a short connection problem, and your offer hasn't changed. Please try again.</p>
      <button type="button" className={`${btnPrimary} mt-5`} disabled={isFetching} onClick={() => refetch()}>{isFetching && <Loader2 aria-hidden className="h-4 w-4 animate-spin" />}Try again</button>
    </Notice>
  );
  if (!offer) return <Notice icon={<SearchX className="h-10 w-10" />} tone="muted" title="We can't find this offer">It may have been removed, or the link isn't valid. Ask the company to send it again.</Notice>;

  const lapsed = offer.status === "sent" && new Date(String(offer.expiresAt).replace(" ", "T")).getTime() <= Date.now();
  const fullName = (offer.candidateName ?? "").trim().replace(/\s+/g, " ");
  const state = answered === "accept" ? "accepted" : answered === "decline" ? "declined" : lapsed ? "expired" : offer.status;
  const co = offer.company;
  if (state === "accepted") {
    const signLink = offer.contractLink && /^https:\/\//i.test(offer.contractLink) ? offer.contractLink : null;
    return (
      <Notice company={co} icon={<CheckCircle2 className="h-11 w-11" />} tone="green" title="You've accepted the offer">
        <p>Thank you{fullName ? `, ${fullName}` : ""}. {co} has been told, and they'll contact you about the next steps.</p>
        {signLink && (
          <div className="mt-6 border-t border-[var(--lp-line)] pt-6">
            <p className="text-[14.5px]">Haven't signed your contract yet? You can still do it on <strong className="break-all font-medium text-[var(--lp-ink)]">{hostOf(signLink)}</strong>.</p>
            <a href={signLink} target="_blank" rel="noopener noreferrer" className={`${btnOutline} !h-11 mt-4 !px-4`}>Open the signing page<ArrowUpRight aria-hidden className="h-4 w-4" /></a>
            <p className="mt-3 text-[12.5px] text-[var(--lp-muted)]">Already signed? You can ignore this.</p>
          </div>
        )}
      </Notice>
    );
  }
  if (state === "declined") return <Notice company={co} icon={<XCircle className="h-11 w-11" />} tone="muted" title="You've declined the offer">Thank you for letting {co} know. We wish you every success.</Notice>;
  if (state === "expired") return <Notice company={co} icon={<Clock className="h-11 w-11" />} tone="signal" title="This offer has expired">The time to answer has passed. If you still want the role, contact {co} and ask whether the offer can be renewed.</Notice>;
  if (state === "withdrawn") return <Notice company={co} icon={<Clock className="h-11 w-11" />} tone="muted" title="This offer is no longer available">{co} has withdrawn it. Please contact them if you have questions.</Notice>;

  const p = pay(offer.compensation);
  const left = timeLeft(offer.expiresAt);
  const link = offer.contractLink && /^https:\/\//i.test(offer.contractLink) ? offer.contractLink : null;
  const notes = offer.compensation.amount != null ? offer.compensation.notes?.trim() : "";
  
  const ask = (a: "accept" | "decline") => { setFailure(null); setConfirm(a); };

  return (
    <Frame company={co}>
      <article className="rounded-[4px] border border-[var(--lp-line)] bg-[var(--lp-card)]">
        <header className="border-b border-[var(--lp-line)] px-6 pb-7 pt-8 sm:px-10">
          <p className="text-[14px] text-[var(--lp-ink-2)]">{fullName ? `${fullName}, we'd like you` : "We'd like you"} to join us.</p>
          <h1 className="lp-serif mt-2 text-[40px] leading-[1.05] sm:text-[48px]">{offer.jobTitle || "Your job offer"}</h1>
          <p className="mt-3 inline-flex items-center rounded-full border border-[var(--lp-line-strong)] px-2.5 py-0.5 text-[12px] text-[var(--lp-ink-2)]">{typeLabel(offer.offerType)}</p>
        </header>

        <section aria-label="Compensation" className="border-b border-[var(--lp-line)] px-6 py-7 sm:px-10">
          <h2 className="text-[13px] font-normal text-[var(--lp-muted)]">Compensation</h2>
          <p className="mt-1 flex flex-wrap items-baseline gap-x-2">
            <span className={`lp-serif lp-tab break-words ${p.period || p.figure.length <= 18 ? "text-[44px] sm:text-[52px]" : "text-[26px]"} leading-none`}>{p.figure}</span>
            {p.period && <span className="text-[15px] text-[var(--lp-ink-2)]">{p.period}</span>}
          </p>
          {notes && <p className="mt-4 max-w-[60ch] whitespace-pre-wrap break-words text-[14.5px] leading-relaxed text-[var(--lp-ink-2)]">{notes}</p>}
        </section>

        <dl className="grid gap-x-8 gap-y-5 border-b border-[var(--lp-line)] px-6 py-7 sm:grid-cols-2 sm:px-10">
          <div>
            <dt className="text-[13px] text-[var(--lp-muted)]">Start date</dt>
            <dd className="mt-1 text-[15px]">{dayOnly(offer.startDate) ?? <span className="text-[var(--lp-ink-2)]">To be agreed with {co}</span>}</dd>
          </div>
          <div>
            <dt className="text-[13px] text-[var(--lp-muted)]">Please answer by</dt>
            <dd className="mt-1 text-[15px]">
              {moment(offer.expiresAt)}
              {left.text && <span className={`ml-2 text-[13px] ${left.urgent ? "font-medium text-[var(--lp-signal)]" : "text-[var(--lp-muted)]"}`}>{left.text}</span>}
            </dd>
          </div>
        </dl>

        {(offer.hasContract || link) && (
          <section aria-label="Contract" className="border-b border-[var(--lp-line)] px-6 py-7 sm:px-10">
            <h2 className="text-[13px] font-normal text-[var(--lp-muted)]">Your contract</h2>
            <div className="mt-3 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex min-w-0 items-start gap-3">
                <FileText aria-hidden className="mt-0.5 h-5 w-5 shrink-0 text-[var(--lp-green)]" />
                <p className="min-w-0 text-[14.5px] leading-relaxed text-[var(--lp-ink-2)]">
                  {link
                    ? <>Read and sign it on <strong className="break-all font-medium text-[var(--lp-ink)]">{hostOf(link)}</strong>. It opens in a new tab. Then come back here and accept the offer.</>
                    : <>Read the contract before you answer. It opens in a new tab as a PDF.</>}
                </p>
              </div>
              {link
                ? <a href={link} target="_blank" rel="noopener noreferrer" className={`${btnOutline} !h-11 shrink-0 !px-4`}>Review and sign<ArrowUpRight aria-hidden className="h-4 w-4" /></a>
                : <button type="button" className={`${btnOutline} !h-11 shrink-0 !px-4`} disabled={contract.isPending} onClick={() => { setContractError(null); const w = window.open("", "_blank"); if (w) w.opener = null; tab.current = w; if (!w) { setContractError("Your browser blocked the new tab. Allow pop-ups for this page and try again."); return; } contract.mutate(); }}>
                    {contract.isPending ? <><Loader2 aria-hidden className="h-4 w-4 animate-spin" />Opening…</> : <>Open the contract<ArrowUpRight aria-hidden className="h-4 w-4" /></>}
                  </button>}
            </div>
            {contractError && <p role="alert" className="mt-3 text-[13.5px] text-[var(--lp-signal)]">{contractError}</p>}
            {link && <p className="mt-3 text-[12.5px] text-[var(--lp-muted)]">Signing happens on that site. Accepting here is a separate step, so do both.</p>}
          </section>
        )}

        <section aria-label="Your answer" className="px-6 py-7 sm:px-10">
          {failure && <p role="alert" className="mb-4 rounded-[3px] border border-[var(--lp-signal)] px-3 py-2.5 text-[14px] text-[var(--lp-signal)]">{failure}</p>}
          {!confirm ? (
            <>
              <h2 className="lp-serif text-[26px] leading-tight">Your answer</h2>
              <p className="mt-1 text-[14px] text-[var(--lp-ink-2)]">You can answer once. {co} is told straight away.</p>
              <div className="mt-5 flex flex-col-reverse gap-3 sm:flex-row sm:items-center">
                <button type="button" className={`${btnQuiet} border border-[var(--lp-line-strong)]`} ref={declineBtn} onClick={() => ask("decline")}>Decline</button>
                <button type="button" className={`${btnPrimary} sm:min-w-[200px]`} ref={askBtn} onClick={() => ask("accept")}><CheckCircle2 aria-hidden className="h-4 w-4" />Accept the offer</button>
              </div>
            </>
          ) : (
            <div ref={confirmRef} tabIndex={-1} role="group" aria-labelledby="oc-title" className="outline-none">
              <h2 id="oc-title" className="lp-serif text-[26px] leading-tight">{confirm === "accept" ? "Accept this offer?" : "Decline this offer?"}</h2>
              <p className="mt-1 text-[14.5px] leading-relaxed text-[var(--lp-ink-2)]">
                {confirm === "accept"
                  ? `${co} will be told you accepted${link ? ", and you should sign the contract on the signing page too" : ""}. You can't change your answer afterwards.`
                  : `${co} will be told you're turning this offer down. You can't change your answer afterwards.`}
              </p>
              <div className="mt-5 flex flex-col-reverse gap-3 sm:flex-row sm:items-center">
                <button type="button" className={`${btnQuiet} border border-[var(--lp-line-strong)]`} disabled={respond.isPending} onClick={() => { setConfirm(null); setTimeout(() => (lastAsked.current === "decline" ? declineBtn : askBtn).current?.focus(), 0); }}>Go back</button>
                <button type="button" className={`${confirm === "decline" ? btnDanger : btnPrimary} sm:min-w-[200px]`} disabled={respond.isPending} onClick={() => respond.mutate(confirm)}>
                  {respond.isPending && <Loader2 aria-hidden className="h-4 w-4 animate-spin" />}{confirm === "accept" ? "Yes, accept" : "Yes, decline"}
                </button>
              </div>
            </div>
          )}
        </section>
      </article>
    </Frame>
  );
}
