/**
 * The HTML version of emails sent to candidates. These go out from a colleague's own Gmail on behalf of the company,
 * so the design is a quiet letter headed by the company's name, not a HireOS advertisement. The words are whatever the
 * workspace's template says (the plain-text version is sent unchanged next to this one); this only lays them out:
 * paragraphs stay paragraphs, and the three personal links HireOS itself created become buttons.
 */
import { renderHtml, type Block } from "./layout";

export interface CandidateLinks { bookingLink?: string; offerUrl?: string; meetingLink?: string }

const oneLine = (s: string, max: number) => s.replace(/[\u0000-\u001f\u007f\u2028\u2029]+/g, " ").replace(/\s+/g, " ").trim().slice(0, max);

export function candidateHtml(p: { subject: string; text: string; companyName: string; senderName: string; links: CandidateLinks }): string {
  const known = new Map<string, string>();
  if (p.links.bookingLink) known.set(p.links.bookingLink, "Choose a time");
  if (p.links.offerUrl) known.set(p.links.offerUrl, "Review your offer");
  if (p.links.meetingLink) known.set(p.links.meetingLink, "Join the interview");

  const blocks: Block[] = [];
  let para: string[] = [];
  const flush = () => { const t = para.join("\n").trim(); if (t) blocks.push({ t: "p", text: t }); para = []; };
  for (const raw of p.text.replace(/\r\n?/g, "\n").split("\n")) {
    const line = raw.trim();
    const label = known.get(line);
    if (label) { flush(); blocks.push({ t: "button", label, url: line }, { t: "link", url: line, intro: "If the button does not work, copy this link into your browser:" }); }
    else if (line === "") flush();
    else para.push(raw.replace(/\s+$/, ""));
  }
  flush();

  const company = oneLine(p.companyName, 100), sender = oneLine(p.senderName, 80);
  const footer = [
    sender ? `Sent by ${sender}${company ? ` on behalf of ${company}` : ""}. Reply to this email to reach ${sender}.` : (company ? `Sent on behalf of ${company}.` : ""),
    "Sent with HireOS",
  ].filter(Boolean);
  return renderHtml({ brand: company ? { kind: "company", name: company } : { kind: "hireos" }, blocks, footer }, p.subject);
}
