import { describe, it, expect } from "vitest";
import express from "express";
import request from "supertest";
import { SignJWT, exportJWK, generateKeyPair, createLocalJWKSet } from "jose";
import { createJwtVerifier, InvalidTokenError } from "../../server/auth2/jwt";
import { csrfGuard } from "../../server/auth2/csrf";
import { parseCookies, cookieNames } from "../../server/auth2/cookies";
import { requireMfaForPrivileged, requireRecentAuth, requireRole, requireTenant } from "../../server/auth2/authenticate";

const ISS = "http://localhost:54321/auth/v1";
const UID = "a0000000-0000-0000-0000-000000000001";

async function setup() {
  const { publicKey, privateKey } = await generateKeyPair("ES256");
  const jwk = { ...(await exportJWK(publicKey)), kid: "k1", alg: "ES256", use: "sig" };
  const other = await generateKeyPair("ES256");
  const mk = (claims: Record<string, unknown> = {}, o: { key?: any; alg?: string; exp?: string; iss?: string; aud?: string } = {}) =>
    new SignJWT({ role: "authenticated", email: "a@b.test", aal: "aal1", ...claims })
      .setProtectedHeader({ alg: (o.alg ?? "ES256") as any, kid: "k1" })
      .setSubject((claims.sub as string) ?? UID).setIssuer(o.iss ?? ISS).setAudience(o.aud ?? "authenticated")
      .setIssuedAt().setExpirationTime(o.exp ?? "5m").sign(o.key ?? privateKey);
  return { verify: createJwtVerifier({ issuer: ISS, keys: createLocalJWKSet({ keys: [jwk] }) }), mk, other };
}

describe("jwt verifier", () => {
  it("accepts a valid token and exposes aal and auth times", async () => {
    const { verify, mk } = await setup();
    const c = await verify(await mk({ aal: "aal2", amr: [{ method: "password", timestamp: 1700000000 }] }));
    expect(c.userId).toBe(UID); expect(c.aal).toBe("aal2"); expect(c.authTimes).toEqual([1700000000]);
  });
  it.each([
    ["wrong key", async (s: any) => s.mk({}, { key: s.other.privateKey })],
    ["expired", async (s: any) => s.mk({}, { exp: "-1m" })],
    ["wrong issuer", async (s: any) => s.mk({}, { iss: "http://evil/auth/v1" })],
    ["wrong audience", async (s: any) => s.mk({}, { aud: "anon" })],
    ["anon role (the public anon key is a valid JWT)", async (s: any) => s.mk({ role: "anon" })],
    ["service role", async (s: any) => s.mk({ role: "service_role" })],
    ["non-uuid subject", async (s: any) => s.mk({ sub: "1" })],
    ["anonymous user", async (s: any) => s.mk({ is_anonymous: true })],
    ["no email", async (s: any) => s.mk({ email: "" })],
    ["garbage", async () => "not.a.jwt"],
  ])("rejects %s", async (_n, make) => {
    const s = await setup();
    await expect(s.verify(await make(s))).rejects.toBeInstanceOf(InvalidTokenError);
  });
  it("rejects HS256 and alg=none tokens", async () => {
    const { verify } = await setup();
    const hs = await new SignJWT({ role: "authenticated", email: "a@b.test" }).setProtectedHeader({ alg: "HS256", kid: "k1" })
      .setSubject(UID).setIssuer(ISS).setAudience("authenticated").setIssuedAt().setExpirationTime("5m").sign(new TextEncoder().encode("x".repeat(32)));
    await expect(verify(hs)).rejects.toBeInstanceOf(InvalidTokenError);
    const none = Buffer.from(JSON.stringify({ alg: "none" })).toString("base64url") + "." +
      Buffer.from(JSON.stringify({ sub: UID, role: "authenticated", email: "a@b.test", aud: "authenticated", iss: ISS, iat: 1, exp: 9999999999 })).toString("base64url") + ".";
    await expect(verify(none)).rejects.toBeInstanceOf(InvalidTokenError);
  });
});

describe("csrf guard", () => {
  const app = express();
  app.use(csrfGuard(["https://app.test"]));
  app.get("/x", (_q, r) => { r.json({ ok: 1 }); });
  app.post("/x", (_q, r) => { r.json({ ok: 1 }); });
  it("lets safe methods through", async () => { await request(app).get("/x").expect(200); });
  it("blocks a POST without the custom header", async () => {
    await request(app).post("/x").set("Origin", "https://app.test").expect(403);
  });
  it("blocks a POST from another origin, a null origin, or no origin", async () => {
    await request(app).post("/x").set("x-hireos-csrf", "1").set("Origin", "https://evil.test").expect(403);
    await request(app).post("/x").set("x-hireos-csrf", "1").set("Origin", "null").expect(403);
    await request(app).post("/x").set("x-hireos-csrf", "1").expect(403);
  });
  it("uses Referer when Origin is missing", async () => {
    await request(app).post("/x").set("x-hireos-csrf", "1").set("Referer", "https://app.test/page").expect(200);
    await request(app).post("/x").set("x-hireos-csrf", "1").set("Referer", "https://evil.test/page").expect(403);
  });
  it("allows header + allowed origin", async () => {
    await request(app).post("/x").set("x-hireos-csrf", "1").set("Origin", "https://app.test").expect(200);
  });
});

describe("cookies", () => {
  it("parses and ignores duplicates and malformed values", () => {
    expect(parseCookies("a=1; b=%E0%A4%A; c=3; a=2")).toEqual({ a: "1", c: "3" });
  });
  it("uses hardened names in production", () => {
    expect(cookieNames({ secureCookies: true }).access.startsWith("__Host-")).toBe(true);
    expect(cookieNames({ secureCookies: true }).refresh.startsWith("__Secure-")).toBe(true);
  });
});

describe("guards", () => {
  const mk = (req: any, mw: any) => { const a = express(); a.use((q, _r, n) => { Object.assign(q, req); n(); }); a.use(mw); a.get("/", (_q, r) => { r.json({ ok: 1 }); }); return request(a).get("/"); };
  const auth = (o: any = {}) => ({ userId: UID, email: "a@b.test", aal: "aal1", authTimes: [], iat: 0, exp: 0, ...o });
  it("requireTenant: 401 without auth, 404 without a workspace", async () => {
    await mk({}, requireTenant).expect(401);
    await mk({ auth: auth() }, requireTenant).expect(404);
    await mk({ auth: auth(), tenant: { accountId: "x", accountName: "n", role: "hiringManager" } }, requireTenant).expect(200);
  });
  it("requireRole compares ranks", async () => {
    const t = (role: string) => ({ auth: auth(), tenant: { accountId: "x", accountName: "n", role } });
    await mk(t("hiringManager"), requireRole(3)).expect(403);
    await mk(t("coo"), requireRole(3)).expect(200);
    await mk(t("director"), requireRole(3)).expect(403);
  });
  it("MFA is required for director and above only", async () => {
    const t = (role: string, aal: string) => ({ auth: auth({ aal }), tenant: { accountId: "x", accountName: "n", role } });
    const r = await mk(t("admin", "aal1"), requireMfaForPrivileged).expect(403);
    expect(r.body.code).toBe("mfa_required");
    await mk(t("director", "aal1"), requireMfaForPrivileged).expect(403);
    await mk(t("admin", "aal2"), requireMfaForPrivileged).expect(200);
    await mk(t("projectManager", "aal1"), requireMfaForPrivileged).expect(200);
  });
  it("recent-auth gate", async () => {
    const now = 1_700_000_000;
    const gate = requireRecentAuth(300, () => now);
    await mk({ auth: auth({ authTimes: [now - 100] }) }, gate).expect(200);
    const r = await mk({ auth: auth({ authTimes: [now - 1000] }) }, gate).expect(403);
    expect(r.body.code).toBe("reauth_required");
    await mk({ auth: auth({ authTimes: [] }) }, gate).expect(403);
  });
});
