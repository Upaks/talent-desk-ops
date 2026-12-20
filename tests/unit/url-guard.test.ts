import { describe, it, expect } from "vitest";
import { assertSafeHttpsUrl, isSlackWebhookUrl } from "../../server/security/url-guard";

const blocked = [
  "http://example.com", "https://localhost", "https://localhost.", "https://127.0.0.1",
  "https://169.254.169.254", "https://10.0.0.5", "https://[::1]", "https://user:pw@example.com",
  "https://metadata.internal", "https://2130706433", "https://0x7f.1", "https://[::ffff:127.0.0.1]",
  "https://[::ffff:a9fe:a9fe]", "https://[::ffff:a00:5]", "https://[64:ff9b::7f00:1]",
  "https://[2002:7f00:1::]", "https://[fe80::1]", "https://[fd00::1]", "https://example.com:8443",
  "https://198.18.0.1", "https://224.0.0.1",
];

describe("assertSafeHttpsUrl", () => {
  it.each(blocked)("rejects %s", async (u) => {
    await expect(assertSafeHttpsUrl(u)).rejects.toThrow();
  });
  it("accepts a public IP literal", async () => {
    await expect(assertSafeHttpsUrl("https://8.8.8.8/x.pdf")).resolves.toBeDefined();
  });
});

describe("isSlackWebhookUrl", () => {
  it.each([
    ["https://hooks.slack.com/services/T/B/X", true],
    ["https://hooks.slack.com.evil.com/services/x", false],
    ["http://hooks.slack.com/services/x", false],
    ["https://evil.com/services/x", false],
    ["https://u:p@hooks.slack.com/services/x", false],
    ["https://hooks.slack.com:8443/services/x", false],
  ])("%s -> %s", (u, exp) => {
    expect(isSlackWebhookUrl(u as string)).toBe(exp);
  });
});

import { isBlockedIp } from "../../server/security/url-guard";

describe("isBlockedIp (raw forms, as returned by dns.lookup)", () => {
  it.each([
    "127.0.0.1", "10.1.2.3", "169.254.169.254", "::1", "::", "::ffff:127.0.0.1", "::ffff:10.0.0.1",
    "::ffff:169.254.169.254", "::ffff:7f00:1", "64:ff9b::7f00:1", "fe80::1", "fd00::1", "2002:7f00:1::", "not-an-ip",
  ])("blocks %s", (ip) => expect(isBlockedIp(ip)).toBe(true));
  it.each(["8.8.8.8", "1.1.1.1", "::ffff:8.8.8.8", "2001:4860:4860::8888"])("allows public %s", (ip) =>
    expect(isBlockedIp(ip)).toBe(false));
});
