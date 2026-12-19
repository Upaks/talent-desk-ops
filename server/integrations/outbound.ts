/** Outbound calls to third parties. Only fixed, named hosts; https only; short timeout; no redirects; capped answer size. */
export class OutboundError extends Error {
  constructor(m: string, readonly status?: number) { super(m); this.name = "OutboundError"; }
}

export interface OutboundOptions {
  method?: "GET" | "POST";
  headers?: Record<string, string>;
  body?: unknown;
  /** Exact host names this call may reach. */
  hosts: readonly string[];
  timeoutMs?: number;
  maxBytes?: number;
}

export async function outboundJson(url: string, o: OutboundOptions): Promise<any> {
  let u: URL;
  try { u = new URL(url); } catch { throw new OutboundError("Bad address"); }
  if (u.protocol !== "https:" || (u.port && u.port !== "443") || u.username || u.password || !o.hosts.includes(u.hostname)) throw new OutboundError("Address not allowed");
  let res: Response;
  try {
    res = await fetch(u, {
      method: o.method ?? "GET", redirect: "error", signal: AbortSignal.timeout(o.timeoutMs ?? 15_000),
      headers: { ...(o.body !== undefined ? { "content-type": "application/json" } : {}), ...(o.headers ?? {}) },
      body: o.body === undefined ? undefined : JSON.stringify(o.body),
    });
  } catch { throw new OutboundError("Could not reach the service"); }
  const max = o.maxBytes ?? 2_000_000;
  const declared = Number(res.headers.get("content-length") ?? 0);
  if (declared > max) throw new OutboundError("Answer too large");
  let text = "";
  if (res.body) { // read at most `max` bytes, whatever the server claims
    const reader = res.body.getReader(); const chunks: Uint8Array[] = []; let got = 0;
    for (;;) { const { done, value } = await reader.read(); if (done) break; got += value.length; if (got > max) { await reader.cancel(); throw new OutboundError("Answer too large"); } chunks.push(value); }
    text = Buffer.concat(chunks).toString("utf8");
  }
  if (!res.ok) throw new OutboundError(`Service answered ${res.status}`, res.status);
  if (!text) return {};
  try { return JSON.parse(text); } catch { return { _text: text.slice(0, 200) }; }
}
