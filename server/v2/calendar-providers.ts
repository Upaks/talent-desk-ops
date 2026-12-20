import { randomUUID } from "node:crypto";
import type { Interval } from "./availability";

/** Everything the app asks of Google Calendar and Calendly, behind an interface so tests never touch the network. */
export interface GoogleApi {
  authUrl(p: { state: string; redirectUri: string; purpose?: "calendar" | "gmail" | "sheets" }): string;
  exchangeCode(code: string, redirectUri: string): Promise<{ accessToken: string; refreshToken?: string; expiresInSec: number; email?: string }>;
  refresh(refreshToken: string): Promise<{ accessToken: string; expiresInSec: number }>;
  freeBusy(accessToken: string, from: Date, to: Date): Promise<Interval[]>;
  /** Send one prepared email (RFC 822 text, base64url) as the signed-in person. */
  sendMail(accessToken: string, rawBase64Url: string): Promise<void>;
  /** Read the first rows of one sheet (read-only). Returns the cell text, header row included. */
  sheetValues(accessToken: string, spreadsheetId: string, tab: string | undefined, maxRows: number, maxCols: number): Promise<string[][]>;
  /** meet: ask Google to add a Meet link. location: a fixed link or place to show on the event. Returns the Meet link when there is one. */
  createEvent(accessToken: string, ev: { summary: string; description: string; start: Date; end: Date; attendeeEmail: string; meet?: boolean; location?: string }): Promise<{ id: string | null; meetUrl: string | null }>;
}
export interface CalendlyApi {
  me(token: string): Promise<{ userUri: string; orgUri: string; email?: string }>;
  /** We choose the signing key and hand it to Calendly, so deliveries can be verified. */
  createWebhook(token: string, p: { url: string; orgUri: string; userUri: string; signingKey: string }): Promise<{ subscriptionUri: string }>;
}
export interface CalendarProviders { google: GoogleApi; calendly: CalendlyApi }

/** Thrown for any provider failure. The message is ours and safe to log; provider bodies are never copied into it. */
export class ProviderError extends Error { constructor(m: string, readonly status?: number) { super(m); this.name = "ProviderError"; } }

async function call(url: string, init: RequestInit & { token?: string; maxChars?: number } = {}): Promise<any> {
  // fixed provider hosts only (no user-supplied URLs reach this function), short timeout, no redirects, capped size
  const { token, maxChars = 1_000_000, ...rest } = init;
  const res = await fetch(url, { ...rest, redirect: "error", signal: AbortSignal.timeout(10_000), headers: { ...(rest.headers ?? {}), ...(token ? { Authorization: `Bearer ${token}` } : {}) } });
  const text = await res.text();
  if (!res.ok) throw new ProviderError(`Provider answered ${res.status}`, res.status);
  if (text.length > maxChars) throw new ProviderError("Provider answer too large", 413);
  try { return text ? JSON.parse(text) : {}; } catch { throw new ProviderError("Provider sent an unreadable answer"); }
}

export function realProviders(env: NodeJS.ProcessEnv = process.env): CalendarProviders {
  const cid = () => { if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET) throw new ProviderError("Google is not configured"); return { id: env.GOOGLE_CLIENT_ID, secret: env.GOOGLE_CLIENT_SECRET }; };
  const form = (o: Record<string, string>) => ({ method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams(o).toString() });
  return {
    google: {
      authUrl: ({ state, redirectUri, purpose }) => {
        const u = new URL("https://accounts.google.com/o/oauth2/v2/auth");
        u.search = new URLSearchParams({ client_id: cid().id, redirect_uri: redirectUri, response_type: "code", access_type: "offline", prompt: "consent",
          scope: purpose === "gmail" ? "https://www.googleapis.com/auth/gmail.send openid email" : purpose === "sheets" ? "https://www.googleapis.com/auth/spreadsheets.readonly openid email" : "https://www.googleapis.com/auth/calendar.events https://www.googleapis.com/auth/calendar.freebusy openid email", state }).toString();
        return u.toString();
      },
      async exchangeCode(code, redirectUri) {
        const c = cid();
        const t = await call("https://oauth2.googleapis.com/token", form({ code, client_id: c.id, client_secret: c.secret, redirect_uri: redirectUri, grant_type: "authorization_code" }));
        if (!t.access_token) throw new ProviderError("No access token");
        let email: string | undefined;
        try { email = JSON.parse(Buffer.from(String(t.id_token).split(".")[1], "base64url").toString()).email; } catch { /* optional */ }
        return { accessToken: t.access_token, refreshToken: t.refresh_token, expiresInSec: Number(t.expires_in) || 3600, email };
      },
      async refresh(refreshToken) {
        const c = cid();
        const t = await call("https://oauth2.googleapis.com/token", form({ refresh_token: refreshToken, client_id: c.id, client_secret: c.secret, grant_type: "refresh_token" }));
        if (!t.access_token) throw new ProviderError("No access token");
        return { accessToken: t.access_token, expiresInSec: Number(t.expires_in) || 3600 };
      },
      async freeBusy(accessToken, from, to) {
        const r = await call("https://www.googleapis.com/calendar/v3/freeBusy", { method: "POST", token: accessToken, headers: { "content-type": "application/json" },
          body: JSON.stringify({ timeMin: from.toISOString(), timeMax: to.toISOString(), items: [{ id: "primary" }] }) });
        const busy = r?.calendars?.primary?.busy;
        if (!Array.isArray(busy) || r?.calendars?.primary?.errors) throw new ProviderError("Calendar could not be read");
        return busy.map((b: any) => ({ start: new Date(b.start), end: new Date(b.end) })).filter((b: Interval) => Number.isFinite(b.start.getTime()) && Number.isFinite(b.end.getTime()));
      },
      async sendMail(accessToken, raw) {
        await call("https://gmail.googleapis.com/gmail/v1/users/me/messages/send", { method: "POST", token: accessToken, headers: { "content-type": "application/json" }, body: JSON.stringify({ raw }) });
      },
      async sheetValues(accessToken, id, tab, maxRows, maxCols) {
        if (!/^[A-Za-z0-9_-]{20,100}$/.test(id)) throw new ProviderError("Bad spreadsheet id");
        const lastCol = (n: number) => { let s = ""; for (; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s; return s; };
        const range = (tab ? "'" + tab.replace(/'/g, "''") + "'!" : "") + "A1:" + lastCol(maxCols) + String(maxRows);
        const r = await call("https://sheets.googleapis.com/v4/spreadsheets/" + id + "/values/" + encodeURIComponent(range) + "?majorDimension=ROWS&valueRenderOption=FORMATTED_VALUE", { token: accessToken, maxChars: 8_000_000 });
        if (!Array.isArray(r?.values)) return [];
        return r.values.map((row: unknown) => (Array.isArray(row) ? row.map((c) => (typeof c === "string" || typeof c === "number" ? String(c) : "")) : []));
      },
      async createEvent(accessToken, ev) {
        const base = { summary: ev.summary, description: ev.description, start: { dateTime: ev.start.toISOString() }, end: { dateTime: ev.end.toISOString() }, attendees: [{ email: ev.attendeeEmail }], ...(ev.location ? { location: ev.location } : {}) };
        const send = (withMeet: boolean) => call(`https://www.googleapis.com/calendar/v3/calendars/primary/events?sendUpdates=all${withMeet ? "&conferenceDataVersion=1" : ""}`, { method: "POST", token: accessToken, headers: { "content-type": "application/json" },
          body: JSON.stringify(withMeet ? { ...base, conferenceData: { createRequest: { requestId: randomUUID(), conferenceSolutionKey: { type: "hangoutsMeet" } } } } : base) });
        let r: any;
        try { r = await send(!!ev.meet); }
        catch (e) { // Meet not allowed for this account (a 4xx answer): still make the event. A timeout is NOT retried, the event may exist already.
          if (!ev.meet || !(e instanceof ProviderError) || !e.status || e.status < 400 || e.status >= 500) throw e;
          r = await send(false);
        }
        if (ev.meet && r?.id && !r?.hangoutLink && !(r?.conferenceData?.entryPoints ?? []).length) {
          await new Promise((ok) => setTimeout(ok, 1500)); // Meet is sometimes still being created: look once more
          try { r = await call(`https://www.googleapis.com/calendar/v3/calendars/primary/events/${encodeURIComponent(r.id)}?conferenceDataVersion=1`, { token: accessToken }); } catch { /* keep the first answer */ }
        }
        const link = typeof r?.hangoutLink === "string" ? r.hangoutLink : (r?.conferenceData?.entryPoints ?? []).find((x: any) => x?.entryPointType === "video")?.uri;
        return { id: typeof r?.id === "string" ? r.id : null, meetUrl: typeof link === "string" && /^https:\/\/[^\s<>"\\\x00-\x1f\x7f]{1,480}$/i.test(link) ? link : null };
      },
    },
    calendly: {
      async me(token) {
        const r = (await call("https://api.calendly.com/users/me", { token }))?.resource;
        if (!r?.uri || !r?.current_organization) throw new ProviderError("Unexpected Calendly answer");
        return { userUri: r.uri, orgUri: r.current_organization, email: r.email };
      },
      async createWebhook(token, p) {
        const r = await call("https://api.calendly.com/webhook_subscriptions", { method: "POST", token, headers: { "content-type": "application/json" },
          body: JSON.stringify({ url: p.url, events: ["invitee.created", "invitee.canceled"], organization: p.orgUri, user: p.userUri, scope: "user", signing_key: p.signingKey }) });
        return { subscriptionUri: String(r?.resource?.uri ?? "") };
      },
    },
  };
}
