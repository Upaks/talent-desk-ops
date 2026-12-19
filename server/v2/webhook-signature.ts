import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Calendly signs each delivery: header `Calendly-Webhook-Signature: t=<unix seconds>,v1=<hex>`,
 * where v1 = HMAC-SHA256(signing key, `${t}.${raw body}`). Checks the signature in constant time and
 * rejects anything older (or further in the future) than the tolerance.
 */
export function verifyCalendlySignature(header: string | undefined, rawBody: Buffer | undefined, signingKey: string, nowMs = Date.now(), toleranceSec = 300): boolean {
  if (!header || !rawBody || !signingKey || header.length > 512) return false;
  const parts = Object.fromEntries(header.split(",").map((p) => { const i = p.indexOf("="); return [p.slice(0, i).trim(), p.slice(i + 1).trim()]; }));
  const t = parts.t, v1 = parts.v1;
  if (!t || !v1 || !/^\d{1,12}$/.test(t) || !/^[0-9a-f]{64}$/i.test(v1)) return false;
  if (Math.abs(nowMs / 1000 - Number(t)) > toleranceSec) return false;
  const expected = createHmac("sha256", signingKey).update(`${t}.`).update(rawBody).digest();
  const given = Buffer.from(v1, "hex");
  return given.length === expected.length && timingSafeEqual(given, expected);
}

/** Use as the `verify` option of express.json so signed webhooks can be checked against the exact bytes received. */
export function rawBodySaver(req: unknown, _res: unknown, buf: Buffer) {
  const r = req as { originalUrl?: string; url?: string; rawBody?: Buffer };
  if ((r.originalUrl ?? r.url ?? "").includes("/webhooks/calendar/")) r.rawBody = Buffer.from(buf);
}
