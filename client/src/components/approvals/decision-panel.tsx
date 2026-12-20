import { useQuery } from "@tanstack/react-query";
import { FileText, Gift, ShieldCheck, ThumbsDown, UserRound, Undo2, Users } from "lucide-react";
import { Avatar, Match, StagePill } from "@/components/candidates/candidate-ui";
import { btnOutline, btnPrimary } from "@/components/jobs/jobs-ui";
import { SectionError } from "@/components/dashboard/section";
import type { Candidate, Offer } from "@/types";
import { ago, dateOf, isAwaiting, momentsOf } from "./approval-model";
import { Evaluations, EvidenceState, useEvidence, Verdict } from "./evidence";

export type DecisionAction = "talent-pool" | "reject" | "reopen";
type Full = Candidate & { notes?: string | null; expectedSalary?: string | null };

const H = ({ children }: { children: React.ReactNode }) => <h3 className="lp-serif mb-3 text-[22px] leading-none text-[var(--lp-ink)]">{children}</h3>;
const Fact = ({ label, children }: { label: string; children: React.ReactNode }) => (
  <div className="min-w-0"><dt className="text-[12px] text-[var(--lp-muted)]">{label}</dt><dd className="mt-0.5 break-words text-[14px] text-[var(--lp-ink)]">{children}</dd></div>
);
const money = (o: Offer) => (o.compensationAmount ? `${o.compensationCurrency ?? ""} ${Number(o.compensationAmount).toLocaleString()}${o.compensationPeriod ? ` per ${o.compensationPeriod}` : ""}`.trim() : null);
const OFFER_WORD: Record<string, string> = { draft: "Draft, not sent", sent: "Sent, waiting for an answer", accepted: "Accepted", declined: "Declined", expired: "Expired", withdrawn: "Withdrawn" };

/** Everything a decision-maker needs about one candidate, with the actions pinned at the bottom. */
export default function DecisionPanel({ c, canDecide, onAction, onOffer, onProfile }: {
  c: Candidate; canDecide: boolean; onAction: (a: DecisionAction) => void; onOffer: () => void; onProfile: () => void;
}) {
  const detail = useQuery<Full>({ queryKey: [`/api/candidates/${c.id}`], staleTime: 0 });
  const offersQ = useQuery<Offer[]>({ queryKey: [`/api/offers?candidateId=${c.id}`], staleTime: 0 });
  const ev = useEvidence(c.id);
  const d: Full = { ...c, ...(detail.data ?? {}) };
  const offers = Array.isArray(offersQ.data) ? offersQ.data : [];
  const offer = offers.find((o) => ["sent", "accepted", "draft"].includes(o.status)) ?? offers[0];
  const moments = momentsOf(d, ev.interviews, offers);
  const awaiting = isAwaiting(c);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="border-b border-[var(--lp-line)] px-5 pb-5 pt-5 sm:px-6">
        <div className="flex items-start gap-4">
          <Avatar name={c.name} size={52} />
          <div className="min-w-0 flex-1 pr-8">
            <h2 className="lp-serif break-words text-[30px] leading-[1.05]">{c.name}</h2>
            <p className="mt-1.5 break-words text-[14px] text-[var(--lp-muted)]">{c.jobTitle || "No job attached"} · {c.email}</p>
            <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2"><StagePill status={c.status} />{c.matchScore != null && <span className="w-44"><Match value={c.matchScore} wide /></span>}</div>
          </div>
        </div>
        <button type="button" onClick={onProfile} className={`${btnOutline} mt-4`}><UserRound aria-hidden className="h-4 w-4" />Open full profile and résumé</button>
      </div>

      <div className="shrink-0 border-b border-[var(--lp-line-strong)] bg-[var(--lp-paper-2)] px-5 py-4 sm:px-6">
        {!canDecide ? (
          <p className="flex items-center gap-2 text-[13.5px] text-[var(--lp-muted)]"><ShieldCheck aria-hidden className="h-4 w-4" />Only admins, CEOs, COOs and directors can make these decisions.</p>
        ) : (
          <>
            <p className="mb-3 flex items-center gap-2 text-[13px] text-[var(--lp-muted)]"><Users aria-hidden className="h-4 w-4" />{awaiting ? "Decisions take effect straight away. A talent pool move or rejection also emails the candidate when your Gmail is connected." : c.status === "offer_sent" ? "An offer is out. Open it to see or withdraw it." : c.status === "offer_accepted" ? "The candidate accepted. Offer details stay available." : "You can reopen this candidate to bring them back to screening."}</p>
            <div className="flex flex-wrap gap-2">
              {(awaiting || c.status === "talent_pool") && <button type="button" onClick={onOffer} className={btnPrimary}><Gift aria-hidden className="h-4 w-4" />Send an offer</button>}
              {["offer_sent", "offer_accepted"].includes(c.status) && <button type="button" onClick={onOffer} className={btnPrimary}><FileText aria-hidden className="h-4 w-4" />Offer details</button>}
              {awaiting && <button type="button" onClick={() => onAction("talent-pool")} className={`${btnOutline} h-11 px-4`}>Add to talent pool</button>}
              {awaiting && <button type="button" onClick={() => onAction("reject")} className={`${btnOutline} h-11 px-4 border-[var(--lp-signal)] text-[var(--lp-signal)] hover:bg-[rgba(200,68,43,0.07)]`}><ThumbsDown aria-hidden className="h-4 w-4" />Reject</button>}
              {["talent_pool", "rejected"].includes(c.status) && <button type="button" onClick={() => onAction("reopen")} className={`${btnOutline} h-11 px-4`}><Undo2 aria-hidden className="h-4 w-4" />Reopen</button>}
            </div>
          </>
        )}
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="space-y-8 px-5 py-6 sm:px-6">
          <section aria-label="What the interviewers think">
            <H>What the interviewers think</H>
            <EvidenceState ev={ev}><Verdict rows={ev.rows} /></EvidenceState>
          </section>

          <section aria-label="About the candidate">
            <H>About the candidate</H>
            {detail.isError && <p className="mb-3 text-[13px] text-[var(--lp-signal)]">Some details could not be loaded. <button type="button" onClick={() => void detail.refetch()} className="lp-focus lp-link font-medium underline">Try again</button></p>}
            <dl className="grid grid-cols-2 gap-x-5 gap-y-3.5">
              <Fact label="Experience">{d.experienceYears != null ? `${d.experienceYears} year${d.experienceYears === 1 ? "" : "s"}` : "Not given"}</Fact>
              <Fact label="Location">{d.location || "Not given"}</Fact>
              <Fact label="Expected salary">{detail.isLoading ? "Loading…" : d.expectedSalary || "Not given"}</Fact>
              <Fact label="Source">{d.source || "Not recorded"}</Fact>
              <Fact label="Applied">{d.createdAt ? <>{dateOf(d.createdAt)} <span className="text-[var(--lp-muted)]">({ago(d.createdAt)})</span></> : "Not recorded"}</Fact>
              <Fact label="Last interview">{d.lastInterviewAt ? ago(d.lastInterviewAt) : "None held"}</Fact>
            </dl>
            {d.skills?.length > 0 && <p className="mt-4 flex flex-wrap gap-1.5">{d.skills.slice(0, 16).map((s) => <span key={s} className="rounded-[3px] border border-[var(--lp-line)] bg-[var(--lp-card)] px-2 py-0.5 text-[12.5px] text-[var(--lp-ink-2)]">{s}</span>)}</p>}
            {d.notes && <blockquote className="mt-4 whitespace-pre-wrap break-words border-l-2 border-[var(--lp-line-strong)] pl-3.5 text-[14px] leading-relaxed text-[var(--lp-ink-2)]">{d.notes}</blockquote>}
          </section>

          <section aria-label="Interview feedback">
            <H>Interview feedback</H>
            <EvidenceState ev={ev}><Evaluations rows={ev.rows} /></EvidenceState>
          </section>

          {offer && (
            <section aria-label="Offer">
              <H>Offer</H>
              <div className="rounded-[4px] border border-[var(--lp-line)] bg-[var(--lp-card)] px-4 py-3.5">
                <p className="flex items-center gap-2 text-[14px] font-medium"><Gift aria-hidden className="h-4 w-4 text-[var(--lp-green)]" />{OFFER_WORD[offer.status] ?? offer.status}</p>
                <dl className="mt-3 grid grid-cols-2 gap-x-5 gap-y-3">
                  <Fact label="Type">{offer.offerType}</Fact>
                  <Fact label="Compensation">{money(offer) ?? "Not stated"}</Fact>
                  {offer.startDate && <Fact label="Start date">{dateOf(offer.startDate)}</Fact>}
                  {(offer.contractLink && /^https:\/\//i.test(offer.contractLink)) ? <Fact label="Contract"><a href={offer.contractLink} target="_blank" rel="noopener noreferrer" className="lp-link">Signing link ({(() => { try { return new URL(offer.contractLink).hostname; } catch { return "external"; } })()})</a></Fact> : offer.hasContract ? <Fact label="Contract">PDF attached</Fact> : null}
                  {offer.sentAt && <Fact label="Sent">{dateOf(offer.sentAt)}</Fact>}
                  {offer.status === "sent" && offer.expiresAt && <Fact label="Answer needed by">{dateOf(offer.expiresAt)}</Fact>}
                  {offer.respondedAt && <Fact label="Answered">{dateOf(offer.respondedAt)}</Fact>}
                </dl>
              </div>
            </section>
          )}
          {offersQ.isError && <SectionError onRetry={() => void offersQ.refetch()} error={offersQ.error} />}

          <section aria-label="History">
            <H>History</H>
            <ol className="relative space-y-4 border-l border-[var(--lp-line-strong)] pl-5">
              {moments.map((m, k) => (
                <li key={`${m.at}-${k}`} className="relative">
                  <span aria-hidden className={`absolute -left-[25px] top-[7px] h-[9px] w-[9px] rounded-full border-2 border-[var(--lp-paper)] ${m.tone === "bad" ? "bg-[var(--lp-signal)]" : m.tone === "mid" ? "bg-[var(--lp-amber)]" : "bg-[var(--lp-green)]"}`} />
                  <p className="text-[14px]">{m.label}{m.note && <span className="text-[var(--lp-muted)]"> · {m.note}</span>}</p>
                  <p className="text-[12.5px] text-[var(--lp-muted)]">{dateOf(m.at)}</p>
                </li>
              ))}
              <li className="relative">
                <span aria-hidden className="absolute -left-[25px] top-[7px] h-[9px] w-[9px] rounded-full border-2 border-[var(--lp-paper)] bg-[var(--lp-ink)]" />
                <p className="text-[14px]">Now: {<span className="font-medium">{c.status.replace(/_/g, " ")}</span>}</p>
                <p className="text-[12.5px] text-[var(--lp-muted)]">Last updated {ago(c.updatedAt)}. Who made an earlier decision is not recorded on this page.</p>
              </li>
            </ol>
          </section>
        </div>
      </div>

    </div>
  );
}
