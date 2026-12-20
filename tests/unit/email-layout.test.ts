import { describe, it, expect } from "vitest";
import { confirmAccountEmail, invitationEmail, resetPasswordEmail } from "../../server/email/system";
import { candidateHtml } from "../../server/email/candidate";
import { renderTemplate, DEFAULT_TEMPLATES } from "../../server/email/templates";
import { esc, safeUrl } from "../../server/email/layout";

const url = "https://app.example.com/auth/reset?token_hash=abc123&type=recovery";

describe("system emails", () => {
  it("reset: link is in the button, the fallback link and the text version, and wording is safe", () => {
    const m = resetPasswordEmail({ url });
    expect(m.subject).toBe("Reset your HireOS password");
    expect(m.html).toContain('href="https://app.example.com/auth/reset?token_hash=abc123&amp;type=recovery"');
    expect(m.text).toContain(url);
    expect(m.text).not.toMatch(/<[a-z]/i);
    expect(m.html).toContain("<!DOCTYPE html>");
  });
  it("confirm: greets by first name and escapes it", () => {
    const m = confirmAccountEmail({ fullName: `<img src=x onerror=1> Ada`, url });
    expect(m.html).not.toContain("<img");
    expect(m.html).toContain("&lt;img");
    expect(confirmAccountEmail({ url }).text).toContain("Hi,");
  });
  it("invitation: names are escaped and shown in the details table", () => {
    const m = invitationEmail({ inviter: `Eve <script>alert(1)</script>`, company: `Acme & Sons`, roleLabel: "Director", url: "https://app.example.com/invite/xyz" });
    expect(m.html).not.toContain("<script>");
    expect(m.html).toContain("Acme &amp; Sons");
    expect(m.html).toContain("Director");
    expect(m.text).toContain("Your role: Director");
    expect(m.subject).toContain("Acme & Sons"); // subjects are plain text, not HTML
    expect(invitationEmail({ inviter: "Eve", company: "Click https://evil.example", roleLabel: "Director", url: "https://app.example.com/invite/x" }).html).not.toContain("://evil.example");
  });
});

describe("candidate emails", () => {
  const links = { bookingLink: "https://app.example.com/book/slug#code=abc" };
  it("turns our own link into a button and keeps the rest as paragraphs", () => {
    const text = renderTemplate(DEFAULT_TEMPLATES.interview_invitation, { candidateName: "Sam", jobTitle: "Engineer", companyName: "Acme", senderName: "Pat", bookingLink: links.bookingLink }).text;
    const html = candidateHtml({ subject: "s", text, companyName: "Acme", senderName: "Pat", links });
    expect(html).toContain("Choose a time");
    expect(html).toContain("Hi Sam,");
    expect(html).toContain("Sent by Pat on behalf of Acme");
  });
  it("never lets template text or names inject HTML", () => {
    const html = candidateHtml({ subject: "s", text: `Hi <b>x</b>\n\n<script>alert(1)</script> https://evil.example/?a=1&b=2`, companyName: `A"<i>`, senderName: "P", links: {} });
    expect(html).not.toContain("<script>");
    expect(html).not.toContain("<b>x</b>");
    expect(html).toContain("&lt;script&gt;");
  });
  it("does not turn other addresses into buttons, and refuses non-web links", () => {
    const html = candidateHtml({ subject: "s", text: "see\nhttps://evil.example/x", companyName: "Acme", senderName: "P", links });
    expect(html).not.toContain("Choose a time");
    expect(safeUrl("javascript:alert(1)")).toBeNull();
    expect(safeUrl("https://ok.example/a?b=1")).not.toBeNull();
    expect(esc(`"'<&>`)).toBe("&quot;&#39;&lt;&amp;&gt;");
  });
});

import { accountExistsEmail } from "../../server/email/system";
describe("account-exists email", () => {
  it("links only to the public sign-in and reset pages and holds no token", () => {
    const m = accountExistsEmail({ signInUrl: "https://app.example.com/auth", resetUrl: "https://app.example.com/auth/forgot" });
    expect(m.subject).toBe("You already have a HireOS account");
    expect(m.html).toContain('href="https://app.example.com/auth"');
    expect(m.html).toContain('href="https://app.example.com/auth/forgot"');
    expect(m.text).toContain("https://app.example.com/auth/forgot");
    expect(m.html + m.text).not.toMatch(/token/i);
    expect(m.text).toContain("ignore this email");
  });
});
