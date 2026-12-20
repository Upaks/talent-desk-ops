/**
 * The one email design for everything HireOS sends. Templates describe WHAT to say as a list of blocks;
 * this file decides how it looks (HTML) and also produces the plain-text twin, so both always agree.
 *
 * Design language = the app's: warm paper background, ink text, forest-green buttons, a serif wordmark.
 * Built for mail clients: tables, inline styles, web-safe fonts, no images, no scripts, no remote CSS.
 * Everything that goes into the HTML is escaped here; callers pass plain strings.
 */

export const EMAIL_COLORS = {
  paper: "#f4f1ea", card: "#fbf9f4", ink: "#16140f", ink2: "#2a2720", muted: "#6b665b",
  line: "#d5d2cb", green: "#1e4d3b", signal: "#c8442b",
} as const;

const SERIF = "'Instrument Serif', Georgia, 'Times New Roman', serif";
const SANS = "-apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif";

export type Block =
  | { t: "p"; text: string }                                  // a paragraph; line breaks are kept
  | { t: "button"; label: string; url: string }               // the main action
  | { t: "link"; url: string; intro?: string }                // the same link as plain text, for clients that hide buttons
  | { t: "details"; rows: [label: string, value: string][] }  // a small table of facts (time, role, workspace)
  | { t: "note"; text: string };                              // quieter small print (security notes, expiry)

export interface EmailSpec {
  /** Short line mail apps show next to the subject. Not visible in the body. */
  preheader?: string;
  /** "hireos" shows the HireOS wordmark. "company" shows the company's name instead (emails to candidates). */
  brand: { kind: "hireos" } | { kind: "company"; name: string };
  heading?: string;
  blocks: Block[];
  /** Small print under the card, one line each. */
  footer: string[];
}

export function esc(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

/** Only web links are ever put in an href. */
export function safeUrl(u: string): string | null {
  return /^https?:\/\/[^\s<>"'\\\u0000-\u001f\u007f]{1,2000}$/i.test(u) ? u : null;
}

/** Escape text and turn bare web addresses into links, keeping line breaks. */
function richText(s: string): string {
  return esc(s)
    .replace(/(https?:\/\/[^\s<]+)/gi, (m) => {
      // the escaped text may end an address with punctuation or an entity; peel those off the link
      const tail = (m.match(/(?:[.,;:!?)]|&(?:amp|lt|gt|quot|#39);)+$/) ?? [""])[0];
      const url = tail ? m.slice(0, m.length - tail.length) : m;
      const raw = url.replace(/&amp;/g, "&");
      return safeUrl(raw) ? `<a href="${url}" style="color:${EMAIL_COLORS.green};text-decoration:underline;word-break:break-all;">${url}</a>${tail}` : m;
    })
    .replace(/\r?\n/g, "<br>");
}

const P = `margin:0 0 16px 0;font-family:${SANS};font-size:16px;line-height:1.6;color:${EMAIL_COLORS.ink2};`;

function renderBlock(b: Block): string {
  switch (b.t) {
    case "p":
      return `<p style="${P}">${richText(b.text)}</p>`;
    case "button": {
      const url = safeUrl(b.url);
      if (!url) return `<p style="${P}">${richText(b.label)}</p>`;
      return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" class="btn" style="margin:8px 0 24px 0;"><tr>`
        + `<td align="center" bgcolor="${EMAIL_COLORS.green}" style="border-radius:3px;background-color:${EMAIL_COLORS.green};mso-padding-alt:14px 28px;">`
        + `<a href="${esc(url)}" target="_blank" style="display:inline-block;padding:14px 28px;font-family:${SANS};font-size:16px;font-weight:600;line-height:1.2;color:${EMAIL_COLORS.paper};text-decoration:none;border-radius:3px;">${esc(b.label)}</a>`
        + `</td></tr></table>`;
    }
    case "link": {
      const url = safeUrl(b.url);
      if (!url) return "";
      return `<p style="margin:0 0 20px 0;font-family:${SANS};font-size:13px;line-height:1.6;color:${EMAIL_COLORS.muted};">${esc(b.intro ?? "If the button does not work, copy this link into your browser:")}<br>`
        + `<a href="${esc(url)}" style="color:${EMAIL_COLORS.green};word-break:break-all;">${esc(url)}</a></p>`;
    }
    case "details":
      return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="margin:4px 0 24px 0;border-top:1px solid ${EMAIL_COLORS.line};">`
        + b.rows.map(([k, v]) => `<tr><td width="38%" valign="top" style="padding:11px 12px 11px 0;border-bottom:1px solid ${EMAIL_COLORS.line};font-family:${SANS};font-size:14px;line-height:1.5;color:${EMAIL_COLORS.muted};">${esc(k)}</td>`
          + `<td valign="top" style="padding:11px 0;border-bottom:1px solid ${EMAIL_COLORS.line};font-family:${SANS};font-size:15px;line-height:1.5;color:${EMAIL_COLORS.ink};">${richText(v)}</td></tr>`).join("")
        + `</table>`;
    case "note":
      return `<p style="margin:0 0 14px 0;font-family:${SANS};font-size:13px;line-height:1.6;color:${EMAIL_COLORS.muted};">${richText(b.text)}</p>`;
  }
}

function renderBrand(brand: EmailSpec["brand"]): string {
  if (brand.kind === "hireos") {
    return `<table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>`
      + `<td valign="middle" width="12" style="width:12px;"><table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr><td width="12" height="12" bgcolor="${EMAIL_COLORS.green}" style="width:12px;height:12px;background-color:${EMAIL_COLORS.green};font-size:0;line-height:0;">&nbsp;</td></tr></table></td>`
      + `<td style="padding-left:9px;font-family:${SERIF};font-size:28px;line-height:1;color:${EMAIL_COLORS.ink};letter-spacing:-0.4px;">HireOS</td></tr></table>`;
  }
  return `<div style="font-family:${SERIF};font-size:26px;line-height:1.1;color:${EMAIL_COLORS.ink};letter-spacing:-0.3px;">${esc(brand.name)}</div>`;
}

export function renderHtml(spec: EmailSpec, title: string): string {
  const pre = spec.preheader
    ? `<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent;mso-hide:all;">${esc(spec.preheader)}${"&nbsp;&zwnj;".repeat(40)}</div>`
    : "";
  const heading = spec.heading
    ? `<h1 style="margin:0 0 18px 0;font-family:${SERIF};font-weight:400;font-size:32px;line-height:1.15;letter-spacing:-0.4px;color:${EMAIL_COLORS.ink};">${esc(spec.heading)}</h1>`
    : "";
  return `<!DOCTYPE html>
<html lang="en" xmlns="http://www.w3.org/1999/xhtml">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light">
<meta name="supported-color-schemes" content="light">
<title>${esc(title)}</title>
<style>
  body { margin:0; padding:0; -webkit-text-size-adjust:100%; -ms-text-size-adjust:100%; }
  table { border-collapse:collapse; }
  @media only screen and (max-width:620px) {
    .container { width:100% !important; }
    .px { padding-left:22px !important; padding-right:22px !important; }
    .btn, .btn td, .btn a { display:block !important; width:100% !important; box-sizing:border-box; }
  }
</style>
</head>
<body style="margin:0;padding:0;background-color:${EMAIL_COLORS.paper};">
${pre}
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${EMAIL_COLORS.paper}" style="background-color:${EMAIL_COLORS.paper};">
<tr><td align="center" style="padding:32px 12px 40px 12px;">
  <table role="presentation" class="container" width="560" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:560px;">
    <tr><td class="px" style="padding:0 4px 22px 4px;">${renderBrand(spec.brand)}</td></tr>
    <tr><td class="px" bgcolor="${EMAIL_COLORS.card}" style="padding:34px 36px 20px 36px;word-break:break-word;overflow-wrap:anywhere;background-color:${EMAIL_COLORS.card};border:1px solid ${EMAIL_COLORS.line};border-top:3px solid ${EMAIL_COLORS.green};border-radius:4px;">
${heading}${spec.blocks.map(renderBlock).join("\n")}
    </td></tr>
    <tr><td class="px" style="padding:20px 4px 0 4px;font-family:${SANS};font-size:12px;line-height:1.7;color:${EMAIL_COLORS.muted};">
${spec.footer.map((l) => esc(l)).join("<br>\n")}
    </td></tr>
  </table>
</td></tr>
</table>
</body>
</html>`;
}

/** The plain-text twin: same words, same order, links written out. */
export function renderText(spec: EmailSpec): string {
  const out: string[] = [];
  if (spec.heading) out.push(spec.heading);
  for (const b of spec.blocks) {
    if (b.t === "p" || b.t === "note") out.push(b.text);
    else if (b.t === "button") out.push(`${b.label}:\n${b.url}`);
    else if (b.t === "link") { /* the button already wrote the address out */ }
    else if (b.t === "details") out.push(b.rows.map(([k, v]) => `${k}: ${v}`).join("\n"));
  }
  const brand = spec.brand.kind === "hireos" ? "HireOS" : spec.brand.name;
  return `${out.join("\n\n")}\n\n--\n${brand}${spec.footer.length ? "\n" + spec.footer.join("\n") : ""}\n`;
}

export interface BuiltEmail { subject: string; text: string; html: string }

export function buildEmail(subject: string, spec: EmailSpec): BuiltEmail {
  return { subject, text: renderText(spec), html: renderHtml(spec, subject) };
}
