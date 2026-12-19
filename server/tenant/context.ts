import { createHmac } from "node:crypto";

export interface TenantContext {
  /** Verified user id (from the Supabase JWT), or null for a system/worker context. */
  userId: string | null;
  /** Workspace the user is acting in, already checked against membership by the caller, or null before one is chosen. */
  accountId: string | null;
}

export interface SignedContext {
  user: string;
  account: string;
  exp: string;
  sig: string;
}

export type DbRole = "hireos_app" | "hireos_public" | "hireos_worker";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Parse CONTEXT_SIGNING_KEY (even-length hex, at least 32 bytes). Throws on anything weaker. */
export function parseSigningKey(hex: string | undefined): Buffer {
  if (!hex || hex.length % 2 !== 0 || !/^[0-9a-fA-F]{64,}$/.test(hex)) {
    throw new Error("CONTEXT_SIGNING_KEY must be an even number of hex characters, at least 64 (32 random bytes)");
  }
  return Buffer.from(hex, "hex");
}

/**
 * Sign {role, user, account, exp}. The database recomputes the HMAC with its own copy of the key
 * (app.context_keys) and the connection's session_user, so a token minted for one role is useless
 * on another, and anything unsigned, tampered, expired, or valid for more than 150 s is rejected.
 */
export function signContext(ctx: TenantContext, key: Buffer, role: DbRole, nowMs = Date.now(), ttlSeconds = 60): SignedContext {
  const user = ctx.userId ?? "";
  const account = ctx.accountId ?? "";
  if (user && !UUID_RE.test(user)) throw new Error("userId must be a uuid");
  if (account && !UUID_RE.test(account)) throw new Error("accountId must be a uuid");
  if (!Number.isInteger(ttlSeconds) || ttlSeconds < 1 || ttlSeconds > 90) throw new Error("ttlSeconds must be between 1 and 90");
  const exp = String(Math.floor(nowMs / 1000) + ttlSeconds);
  const sig = createHmac("sha256", key).update(`v1|${role}|${user}|${account}|${exp}`, "utf8").digest("hex");
  return { user, account, exp, sig };
}
