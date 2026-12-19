/**
 * SSRF protection for any server-side fetch of a user-supplied URL.
 *
 * Two layers:
 *  1. assertSafeHttpsUrl(): cheap up-front validation (https, port 443, no credentials, host resolves to public IPs).
 *  2. safeHttpsAgent: an https.Agent whose DNS lookup re-validates the address it is about to CONNECT to,
 *     which closes the DNS-rebinding window between the check and the request.
 */

import { BlockList, isIP } from "node:net";
import { lookup as dnsLookup } from "node:dns";
import { lookup as dnsLookupAsync } from "node:dns/promises";
import https from "node:https";

const blocked = new BlockList();
// IPv4: loopback, private, link-local (cloud metadata), CGNAT, test nets, benchmarking, multicast/reserved
for (const [net, prefix] of [
  ["0.0.0.0", 8],
  ["10.0.0.0", 8],
  ["100.64.0.0", 10],
  ["127.0.0.0", 8],
  ["169.254.0.0", 16],
  ["172.16.0.0", 12],
  ["192.0.0.0", 24],
  ["192.0.2.0", 24],
  ["192.168.0.0", 16],
  ["198.18.0.0", 15],
  ["198.51.100.0", 24],
  ["203.0.113.0", 24],
  ["224.0.0.0", 3],
] as [string, number][]) {
  blocked.addSubnet(net, prefix, "ipv4");
}
// IPv6: unspecified/loopback, IPv4-compatible and IPv4-mapped (any form), NAT64, 6to4, ULA, link/site-local, discard, docs
for (const [net, prefix] of [
  ["64:ff9b::", 96],
  ["100::", 64],
  ["2001:db8::", 32],
  ["2002::", 16],
  ["fc00::", 7],
  ["fe80::", 10],
  ["fec0::", 10],
  ["ff00::", 8],
] as [string, number][]) {
  blocked.addSubnet(net, prefix, "ipv6");
}

/** Expand an IPv6 literal to 8 16-bit groups (handles "::" and an embedded dotted IPv4 tail). */
function expandIPv6(ip: string): number[] | null {
  let addr = ip.toLowerCase().split("%")[0];
  const dotted = addr.match(/^(.*:)(\d+\.\d+\.\d+\.\d+)$/);
  if (dotted) {
    const o = dotted[2].split(".").map(Number);
    if (o.some((n) => n > 255)) return null;
    addr = dotted[1] + ((o[0] << 8) | o[1]).toString(16) + ":" + ((o[2] << 8) | o[3]).toString(16);
  }
  const halves = addr.split("::");
  if (halves.length > 2) return null;
  const head = halves[0] ? halves[0].split(":") : [];
  const tail = halves.length === 2 && halves[1] ? halves[1].split(":") : [];
  const fill = halves.length === 2 ? 8 - head.length - tail.length : 0;
  if (fill < 0 || (halves.length === 1 && head.length !== 8)) return null;
  const groups = [...head, ...Array(fill).fill("0"), ...tail].map((g) => parseInt(g, 16));
  return groups.length === 8 && groups.every((g) => Number.isInteger(g) && g >= 0 && g <= 0xffff) ? groups : null;
}

export function isBlockedIp(ip: string): boolean {
  const family = isIP(ip);
  if (family === 0) return true; // not an IP: refuse
  if (family === 4) return blocked.check(ip, "ipv4");

  const g = expandIPv6(ip);
  if (!g) return true;
  // ::/96 (unspecified, loopback, IPv4-compatible): block outright
  if (g.slice(0, 6).every((x) => x === 0)) return true;
  // ::ffff:0:0/96 (IPv4-mapped, any textual form): judge by the embedded IPv4 address
  if (g.slice(0, 5).every((x) => x === 0) && g[5] === 0xffff) {
    const v4 = [g[6] >> 8, g[6] & 255, g[7] >> 8, g[7] & 255].join(".");
    return blocked.check(v4, "ipv4");
  }
  return blocked.check(ip, "ipv6");
}

export class UnsafeUrlError extends Error {}

/** Throws UnsafeUrlError unless the URL is a public https URL on port 443 (optionally on an allowed host). */
export async function assertSafeHttpsUrl(
  raw: string,
  opts: { allowedHosts?: string[] } = {}
): Promise<URL> {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new UnsafeUrlError("Invalid URL");
  }
  if (url.protocol !== "https:") throw new UnsafeUrlError("Only https URLs are allowed");
  if (url.username || url.password) throw new UnsafeUrlError("URLs with credentials are not allowed");
  if (url.port && url.port !== "443") throw new UnsafeUrlError("Only port 443 is allowed");

  const host = url.hostname.replace(/^\[|\]$/g, "").replace(/\.$/, "").toLowerCase();
  if (opts.allowedHosts && !opts.allowedHosts.some((h) => host === h || host.endsWith("." + h))) {
    throw new UnsafeUrlError("Host is not allowed");
  }
  if (host === "localhost" || host.endsWith(".localhost") || host.endsWith(".internal") || host.endsWith(".local")) {
    throw new UnsafeUrlError("Host is not allowed");
  }

  if (isIP(host)) {
    if (isBlockedIp(host)) throw new UnsafeUrlError("Host is not allowed");
    return url;
  }

  let addrs: { address: string }[];
  try {
    addrs = await dnsLookupAsync(host, { all: true });
  } catch {
    throw new UnsafeUrlError("Host could not be resolved");
  }
  if (addrs.length === 0 || addrs.some((a) => isBlockedIp(a.address))) {
    throw new UnsafeUrlError("Host is not allowed");
  }
  return url;
}

/**
 * https.Agent that refuses to connect to a blocked address. Because the check happens in the
 * lookup that the socket actually uses, a hostname that rebinds to an internal IP is rejected.
 * Pass it to axios as `httpsAgent`.
 */
export const safeHttpsAgent = new https.Agent({
  lookup: ((hostname: string, options: any, callback: any) => {
    dnsLookup(hostname, options, (err, address, family) => {
      if (err) return callback(err, address, family);
      const list: { address: string }[] = Array.isArray(address) ? address : [{ address: address as string }];
      if (list.length === 0 || list.some((a) => isBlockedIp(a.address))) {
        return callback(new UnsafeUrlError("Host is not allowed"), address, family);
      }
      return callback(null, address, family);
    });
  }) as any,
});

/** Slack incoming webhooks only. */
export function isSlackWebhookUrl(raw: string): boolean {
  try {
    const u = new URL(raw);
    return (
      u.protocol === "https:" &&
      u.hostname === "hooks.slack.com" &&
      !u.username &&
      !u.password &&
      (u.port === "" || u.port === "443") &&
      u.pathname.startsWith("/services/")
    );
  } catch {
    return false;
  }
}
