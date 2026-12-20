/**
 * Emails HireOS sends to the people who use it (sign-up, password reset, workspace invitations).
 * Each one says why it was sent, gives one clear action, and says what to do if it was not expected.
 * They never contain a password or any secret other than the single-use link the person needs.
 */
import { buildEmail, type BuiltEmail, type EmailSpec } from "./layout";

// names are shown inside a HireOS-branded email, so a web address typed into a name is removed rather than turned into a link
const oneLine = (s: string, max = 80) => s.replace(/[\u0000-\u001f\u007f\u2028\u2029]+/g, " ").replace(/https?:\/\//gi, "").replace(/\s+/g, " ").trim().slice(0, max);

const FOOTER = [
  "You are receiving this because this address was used with HireOS.",
  "This is an automated message. Please do not forward it: the link inside is meant for you only.",
];

function make(subject: string, spec: Omit<EmailSpec, "brand" | "footer">): BuiltEmail {
  return buildEmail(subject, { ...spec, brand: { kind: "hireos" }, footer: FOOTER });
}

/** After sign-up: confirm the address and choose a password (the link does both). */
export function confirmAccountEmail(p: { fullName?: string; url: string }): BuiltEmail {
  const first = oneLine(p.fullName ?? "", 60).split(" ")[0];
  return make("Confirm your email to finish setting up HireOS", {
    preheader: "One step left: confirm your email and choose your password.",
    heading: "Confirm your email",
    blocks: [
      { t: "p", text: `${first ? `Hi ${first},` : "Hi,"}\n\nWelcome to HireOS. Confirm your email address to finish creating your workspace and choose your password.` },
      { t: "button", label: "Confirm email and choose password", url: p.url },
      { t: "link", url: p.url },
      { t: "note", text: "The link works once and expires soon. If you did not sign up for HireOS, you can ignore this email and nothing will be created." },
    ],
  });
}

/** Someone asked to reset a password. */
export function resetPasswordEmail(p: { url: string }): BuiltEmail {
  return make("Reset your HireOS password", {
    preheader: "Use this link to choose a new password.",
    heading: "Reset your password",
    blocks: [
      { t: "p", text: "We received a request to reset the password for the HireOS account linked to this email address." },
      { t: "button", label: "Choose a new password", url: p.url },
      { t: "link", url: p.url },
      { t: "note", text: "The link works once and expires soon. If you asked more than once, use the newest email." },
      { t: "note", text: "Did not ask for this? You can ignore this email. Your password has not changed and no one can sign in without it. HireOS will never ask you for your password by email." },
    ],
  });
}

/** A workspace admin invited someone to join. */
export function invitationEmail(p: { inviter: string; company: string; roleLabel: string; url: string }): BuiltEmail {
  const inviter = oneLine(p.inviter), company = oneLine(p.company);
  return make(`${inviter} invited you to join ${company} on HireOS`, {
    preheader: `${inviter} has added you to ${company}'s hiring workspace.`,
    heading: `Join ${company} on HireOS`,
    blocks: [
      { t: "p", text: `${inviter} invited you to the hiring workspace for ${company}, where the team manages roles, candidates and interviews in one place.` },
      { t: "details", rows: [["Workspace", company], ["Your role", p.roleLabel], ["Invited by", inviter]] },
      { t: "button", label: "Accept invitation", url: p.url },
      { t: "link", url: p.url },
      { t: "note", text: "The invitation works once and expires in 7 days. If you were not expecting it, you can ignore this email." },
    ],
  });
}

/**
 * Someone tried to sign up with an address that already has a confirmed account. Only the owner of the mailbox sees this;
 * the sign-up page itself answers everyone the same way, so it never reveals which addresses are registered.
 * The links go to the public sign-in and reset pages (no token inside), so this email carries nothing that grants access.
 */
export function accountExistsEmail(p: { signInUrl: string; resetUrl: string }): BuiltEmail {
  return make("You already have a HireOS account", {
    preheader: "Someone tried to sign up with this address. You can sign in instead.",
    heading: "You already have an account",
    blocks: [
      { t: "p", text: "Someone, possibly you, tried to sign up for HireOS with this email address. There is already an account for it, so nothing new was created." },
      { t: "button", label: "Sign in", url: p.signInUrl },
      { t: "p", text: `Forgotten your password? You can choose a new one here:\n${p.resetUrl}` },
      { t: "note", text: "If this was not you, you can ignore this email. No one can get into your account without your password." },
    ],
  });
}
