import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

/** Which row a secret belongs to. Bound into the ciphertext (AAD) so it cannot be copied to another row. */
export interface SecretScope { accountId: string; integrationId: string; provider: string }

/** The stored secret cannot be read (retired key, corruption or moved row). Recoverable by writing a fresh set. */
export class SecretUnreadableError extends Error { constructor(m: string) { super(m); this.name = "SecretUnreadableError"; } }

export interface Keyring {
  /** Encrypt with the newest key. Format: v{version}.{nonce}.{ciphertext+tag} (base64url). */
  encrypt(plaintext: string, scope: SecretScope): { ciphertext: string; keyVersion: number };
  decrypt(ciphertext: string, scope: SecretScope): string;
  readonly currentVersion: number;
}

const b64 = (b: Buffer) => b.toString("base64url");
const aad = (s: SecretScope, version: number) => Buffer.from(`${s.accountId}|${s.integrationId}|${s.provider}|${version}`, "utf8");

/**
 * ENCRYPTION_KEYS = "1:<64 hex>,2:<64 hex>". The highest version encrypts; older ones only decrypt (rotation).
 * Refuses short, non-hex, repeated or obviously patterned keys.
 */
export function parseKeyring(spec: string | undefined): Keyring {
  if (!spec) throw new Error("ENCRYPTION_KEYS is not set");
  const keys = new Map<number, Buffer>();
  for (const part of spec.split(",").map((p) => p.trim()).filter(Boolean)) {
    const m = /^(\d{1,4}):([0-9a-fA-F]{64})$/.exec(part);
    if (!m) throw new Error("ENCRYPTION_KEYS entries must look like 1:<64 hex characters>");
    const version = Number(m[1]);
    if (version < 1 || version > 32000 || keys.has(version)) throw new Error("ENCRYPTION_KEYS versions must be unique numbers from 1");
    const key = Buffer.from(m[2], "hex");
    if (new Set(key).size < 8) throw new Error("ENCRYPTION_KEYS contains a key that is not random");
    for (const other of Array.from(keys.values())) if (other.equals(key)) throw new Error("ENCRYPTION_KEYS reuses a key under two versions");
    keys.set(version, key);
  }
  if (!keys.size) throw new Error("ENCRYPTION_KEYS is empty");
  const currentVersion = Math.max(...Array.from(keys.keys()));
  return {
    currentVersion,
    encrypt(plaintext, scope) {
      const nonce = randomBytes(12);
      const c = createCipheriv("aes-256-gcm", keys.get(currentVersion)!, nonce);
      c.setAAD(aad(scope, currentVersion));
      const enc = Buffer.concat([c.update(plaintext, "utf8"), c.final(), c.getAuthTag()]);
      return { ciphertext: `v${currentVersion}.${b64(nonce)}.${b64(enc)}`, keyVersion: currentVersion };
    },
    decrypt(ciphertext, scope) {
      const m = /^v(\d+)\.([A-Za-z0-9_-]+)\.([A-Za-z0-9_-]+)$/.exec(ciphertext);
      if (!m) throw new SecretUnreadableError("Unreadable secret");
      const version = Number(m[1]);
      const key = keys.get(version);
      if (!key) throw new SecretUnreadableError("Secret was encrypted with a key that is no longer configured");
      const nonce = Buffer.from(m[2], "base64url");
      const raw = Buffer.from(m[3], "base64url");
      if (nonce.length !== 12 || raw.length < 17) throw new SecretUnreadableError("Unreadable secret");
      const d = createDecipheriv("aes-256-gcm", key, nonce);
      d.setAAD(aad(scope, version));
      d.setAuthTag(raw.subarray(raw.length - 16));
      try { return Buffer.concat([d.update(raw.subarray(0, raw.length - 16)), d.final()]).toString("utf8"); }
      catch { throw new SecretUnreadableError("Secret failed its integrity check"); }
    },
  };
}
