import { describe, expect, it } from "vitest";
import { randomBytes } from "node:crypto";
import { parseKeyring } from "../../server/secrets/keyring";

const k = () => randomBytes(32).toString("hex");
const scope = { accountId: "a1", integrationId: "i1", provider: "calendly" };

describe("keyring", () => {
  it("round-trips and uses a fresh nonce each time", () => {
    const r = parseKeyring(`1:${k()}`);
    const a = r.encrypt("hello", scope), b = r.encrypt("hello", scope);
    expect(a.ciphertext).not.toBe(b.ciphertext);
    expect(r.decrypt(a.ciphertext, scope)).toBe("hello");
    expect(a.ciphertext).toMatch(/^v1\./);
  });
  it("refuses to decrypt for another row, provider or after tampering", () => {
    const r = parseKeyring(`1:${k()}`);
    const { ciphertext } = r.encrypt("s", scope);
    expect(() => r.decrypt(ciphertext, { ...scope, integrationId: "i2" })).toThrow();
    expect(() => r.decrypt(ciphertext, { ...scope, accountId: "a2" })).toThrow();
    expect(() => r.decrypt(ciphertext, { ...scope, provider: "slack" })).toThrow();
    const parts = ciphertext.split(".");
    const flip = Buffer.from(parts[2], "base64url"); flip[0] ^= 1;
    expect(() => r.decrypt(`${parts[0]}.${parts[1]}.${flip.toString("base64url")}`, scope)).toThrow();
  });
  it("rotates: newest key encrypts, older keys still decrypt", () => {
    const k1 = k(), k2 = k();
    const old = parseKeyring(`1:${k1}`).encrypt("x", scope).ciphertext;
    const r = parseKeyring(`1:${k1},2:${k2}`);
    expect(r.currentVersion).toBe(2);
    expect(r.encrypt("y", scope).keyVersion).toBe(2);
    expect(r.decrypt(old, scope)).toBe("x");
    expect(() => parseKeyring(`2:${k2}`).decrypt(old, scope)).toThrow();
  });
  it("rejects bad configuration", () => {
    expect(() => parseKeyring(undefined)).toThrow();
    expect(() => parseKeyring("")).toThrow();
    expect(() => parseKeyring("1:abcd")).toThrow();
    expect(() => parseKeyring(`1:${"00".repeat(32)}`)).toThrow();
    expect(() => parseKeyring(`1:${"ab".repeat(32)}`)).toThrow();
    const same = k();
    expect(() => parseKeyring(`1:${same},2:${same}`)).toThrow();
    expect(() => parseKeyring(`1:${k()},1:${k()}`)).toThrow();
  });
});
