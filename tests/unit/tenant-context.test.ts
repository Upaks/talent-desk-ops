import { describe, it, expect } from "vitest";
import { createHmac } from "node:crypto";
import { parseSigningKey, signContext } from "../../server/tenant/context";

const KEY = "ab".repeat(32);
const U = "a0000000-0000-0000-0000-000000000001";
const A = "b0000000-0000-0000-0000-000000000002";

describe("signContext", () => {
  const key = parseSigningKey(KEY);
  it("matches the HMAC the database recomputes", () => {
    const s = signContext({ userId: U, accountId: A }, key, "hireos_app", 1_700_000_000_000, 30);
    expect(s.exp).toBe("1700000030");
    const expected = createHmac("sha256", Buffer.from(KEY, "hex")).update(`v1|hireos_app|${U}|${A}|1700000030`).digest("hex");
    expect(s.sig).toBe(expected);
  });
  it("signs null ids as empty strings", () => {
    const s = signContext({ userId: null, accountId: null }, key, "hireos_app", 1_700_000_000_000);
    expect(s.user).toBe("");
    expect(s.account).toBe("");
  });
  it("rejects non-uuid ids (no injection into the signed string)", () => {
    expect(() => signContext({ userId: "x|y", accountId: A }, key, "hireos_app")).toThrow();
    expect(() => signContext({ userId: U, accountId: "1; drop table" }, key, "hireos_app")).toThrow();
  });
  it("rejects long lifetimes", () => {
    expect(() => signContext({ userId: U, accountId: A }, key, "hireos_app", Date.now(), 600)).toThrow();
  });
  it("rejects weak keys", () => {
    expect(() => parseSigningKey("short")).toThrow();
    expect(() => parseSigningKey(undefined)).toThrow();
    expect(() => parseSigningKey("zz".repeat(32))).toThrow();
    expect(() => parseSigningKey("a".repeat(65))).toThrow();
  });
});

describe("signContext ttl bounds", () => {
  const key = parseSigningKey(KEY);
  it.each([0, -1, 91, NaN, 1.5, Infinity])("rejects ttl %s", (ttl) => {
    expect(() => signContext({ userId: U, accountId: A }, key, "hireos_app", Date.now(), ttl)).toThrow();
  });
  it.each([1, 60, 90])("accepts ttl %s", (ttl) => {
    expect(() => signContext({ userId: U, accountId: A }, key, "hireos_app", Date.now(), ttl)).not.toThrow();
  });
});
