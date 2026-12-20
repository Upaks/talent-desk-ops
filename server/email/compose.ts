// nodemailer ships a message builder; we only use that (no SMTP), so headers and encodings are handled by a maintained library.
// @ts-ignore (no types for the internal path)
import MailComposer from "nodemailer/lib/mail-composer";

/** Build one email as a base64url "raw" message for the Gmail API: plain text, plus an HTML version when given (sent as "alternative"). */
export async function composeRaw(m: { from: string; fromName?: string; to: string; subject: string; text: string; html?: string }): Promise<string> {
  const clean = (s: string) => s.replace(/[\r\n\u2028\u2029<>"]+/g, " ").trim();
  const mail = new MailComposer({
    from: m.fromName ? { name: clean(m.fromName).slice(0, 100), address: m.from } : m.from,
    to: { name: "", address: m.to }, subject: m.subject, text: m.text, ...(m.html ? { html: m.html } : {}), textEncoding: "quoted-printable",
    headers: { "X-Mailer": "HireOS" },
  });
  const buf: Buffer = await new Promise((resolve, reject) => mail.compile().build((e: Error | null, b: Buffer) => (e ? reject(e) : resolve(b))));
  return buf.toString("base64url");
}
