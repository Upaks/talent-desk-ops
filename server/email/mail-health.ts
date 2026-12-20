/**
 * Watches HireOS's own emails (sign-up, password reset, invitations) so a broken mail setup is noticed in minutes,
 * not when a customer complains. Sign-up and reset requests answer "check your email" whatever happens (so nobody can
 * test which addresses exist), which means a failure there is invisible to the person waiting. This makes it visible to YOU:
 *   - every failure is logged with a plain-language reason and what to check
 *   - three failures in a row raise an alert (a Slack message if ALERT_SLACK_WEBHOOK_URL is set, always a loud log line)
 *   - the mail settings are tested once when the server starts
 * It never changes what happens to an email: a failed send still throws exactly as before.
 * Recipient addresses are shortened in logs, and no message body or link is ever logged.
 */

export interface MailMessage { to: string; subject: string; text: string; html?: string }
export interface MailSender { send(msg: MailMessage): Promise<void> }

/** "recipient" = that one address was refused (a typo, a closed mailbox). It is logged but is not a sign that mail is broken. */
export interface MailProblem { kind: "login" | "sender" | "recipient" | "unreachable" | "limit" | "other"; hint: string }

/** Turn a mail-library error into something a non-expert can act on. */
export function classifyMailError(e: unknown): MailProblem {
  const err = (e ?? {}) as { code?: string; responseCode?: number; message?: string };
  const code = String(err.code ?? ""), rc = Number(err.responseCode ?? 0), msg = String(err.message ?? "");
  if (code === "EAUTH" || [530, 534, 535].includes(rc) || /invalid login|authentication failed|username and password/i.test(msg))
    return { kind: "login", hint: "The mail server refused the SMTP login. Check SMTP_USER and SMTP_PASS (Gmail needs an app password, not your normal password)." };
  // limits first: Gmail's "daily quota exceeded" arrives as a 550, which would otherwise look like a sender problem
  if ([421, 450, 451, 452].includes(rc) || (rc >= 400 && rc < 500) || /\b(quota|rate[- ]limit(ed)?|too many|exceeded|throttl\w*)\b/i.test(msg))
    return { kind: "limit", hint: "The mail provider is limiting sending (a daily or per-minute limit, or a temporary problem). Wait, or check the plan's limits." };
  if (["ECONNECTION", "ETIMEDOUT", "ESOCKET", "EDNS", "ECONNREFUSED", "ENOTFOUND", "EAI_AGAIN"].includes(code) || /timed? ?out|getaddrinfo|ECONNREFUSED|wrong version number|ssl routines/i.test(msg))
    return { kind: "unreachable", hint: "Could not reach the mail server securely. Check SMTP_HOST and SMTP_PORT, that SMTP_SECURE matches the port (false for 587, true for 465), and that this computer or host may connect out on that port." };
  // one address refused (typo, closed mailbox): not an outage
  if (/\b(user unknown|no such user|unknown user|mailbox (unavailable|not found|full|does not exist)|recipient address rejected|does not exist|invalid (mail)?box)\b/i.test(msg))
    return { kind: "recipient", hint: "The mail server refused that recipient address (a typo or a closed mailbox). Other emails are not affected." };
  if (code === "EENVELOPE" || [550, 551, 553, 554].includes(rc) || /\b5\.7\.\d+\b|\brelay\b|not authori[sz]ed|sender/i.test(msg))
    return { kind: "sender", hint: "The mail server refused the message. Most often SMTP_FROM is not an address your provider has verified; it can also be a refused recipient. Check SMTP_FROM first." };
  return { kind: "other", hint: `Unexpected mail error${code ? ` (${code})` : ""}. See the server log for the message.` };
}

/** a***@example.com: enough to tell which mail it was, not enough to be personal data in a log. */
export function maskAddress(a: string): string {
  const [u, d] = String(a).split("@");
  return d ? `${(u ?? "").slice(0, 1)}***@${d}` : "***";
}

export interface MailHealthDeps {
  /** Called when mail has been failing repeatedly. Optional: without it the alert is a log line only. */
  alert?: (text: string) => Promise<void>;
  log?: (msg: string) => void;
  now?: () => number;
  /** How many failures in a row raise the alert (default 3). */
  threshold?: number;
  /** Minimum time between two alerts (default 30 minutes). */
  alertEveryMs?: number;
}

export function createMailHealth(deps: MailHealthDeps = {}) {
  const log = deps.log ?? ((m: string) => console.error(m));
  const now = deps.now ?? Date.now;
  const threshold = deps.threshold ?? 3, every = deps.alertEveryMs ?? 30 * 60_000;
  let streak = 0, since = 0, lastAlert = 0, lastOk: number | null = null, lastProblem: MailProblem | null = null;

  async function raise(p: MailProblem) {
    const t = now();
    if (lastAlert && t - lastAlert < every) return;
    lastAlert = t;
    const text = `HireOS ALERT: ${streak} system emails in a row have failed to send (sign-up, password reset or invitations may not be reaching people). ${p.hint}`;
    log(`[mail] ${text}`);
    if (deps.alert) { try { await deps.alert(text); } catch { log("[mail] the alert itself could not be delivered"); } }
  }

  function failed(msg: MailMessage, e: unknown) {
    const p = classifyMailError(e);
    if (streak === 0) since = now();
    if (p.kind !== "recipient") { streak++; lastProblem = p; } // one refused address must not look like an outage
    log(`[mail] FAILED to=${maskAddress(msg.to)} subject="${msg.subject.slice(0, 60)}" reason=${p.kind}. ${p.hint}`);
    if (p.kind !== "recipient" && streak >= threshold) void raise(p);
  }
  function ok() {
    if (streak >= threshold) log(`[mail] sending works again after ${streak} failures`);
    // lastAlert is deliberately kept: if mail keeps flapping, the quiet period still limits how often you are alerted
    streak = 0; lastOk = now(); lastProblem = null;
  }

  return {
    /** Same sender, with the outcome recorded. Errors are passed on unchanged. */
    wrap(inner: MailSender): MailSender {
      return {
        async send(msg) {
          try { await inner.send(msg); ok(); }
          catch (e) { failed(msg, e); throw e; }
        },
      };
    },
    /** Test the mail settings once at start-up (an SMTP login check; sends nothing). */
    async checkAtStart(verify: (() => Promise<unknown>) | undefined) {
      if (!verify) return;
      try { await verify(); log("[mail] SMTP connection and login are working"); }
      catch (e) { const p = classifyMailError(e); lastProblem = p; log(`[mail] SMTP CHECK FAILED (${p.kind}). ${p.hint}`); }
    },
    snapshot: () => ({ failuresInARow: streak, since: streak ? since : null, lastOk, lastProblem }),
  };
}
