import { sql } from "drizzle-orm";
import type { Tx } from "../tenant/tenant";
import { SecretUnreadableError, type Keyring, type SecretScope } from "./keyring";
export { SecretUnreadableError };

export type SecretMap = Record<string, string>;

async function scopeOf(tx: Tx, integrationId: string): Promise<SecretScope | null> {
  const r = await tx.execute(sql`select account_id, provider from app.integrations where id = ${integrationId}::uuid`);
  const row = r.rows[0] as { account_id: string; provider: string } | undefined;
  return row ? { accountId: row.account_id, integrationId, provider: row.provider } : null;
}

/** Read and decrypt an integration's secrets. Runs inside an existing tenant (or worker) transaction; the database checks who may read. */
export async function readSecrets(tx: Tx, ring: Keyring, integrationId: string): Promise<SecretMap | null> {
  const scope = await scopeOf(tx, integrationId);
  if (!scope) return null;
  const r = await tx.execute(sql`select ciphertext from app.get_integration_secret(${integrationId}::uuid)`);
  const row = r.rows[0] as { ciphertext: string } | undefined;
  if (!row) return {};
  try { return JSON.parse(ring.decrypt(row.ciphertext, scope)) as SecretMap; }
  catch (e) { if (e instanceof SyntaxError) throw new SecretUnreadableError("Unreadable secret"); throw e; }
}

/** Merge changes into the stored secrets (a null value removes a key) and re-encrypt with the newest key. Returns the key names now stored. */
export async function writeSecrets(tx: Tx, ring: Keyring, integrationId: string, changes: Record<string, string | null>, expiresAt: Date | null = null, replace = false): Promise<string[] | null> {
  // lock the integration row so two simultaneous writes cannot overwrite each other's keys
  await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${integrationId}::text, 0))`);
  const scope = await scopeOf(tx, integrationId);
  if (!scope) return null;
  const current = replace ? {} : ((await readSecrets(tx, ring, integrationId)) ?? {});
  for (const [k, v] of Object.entries(changes)) { if (v === null) delete current[k]; else current[k] = v; }
  const { ciphertext, keyVersion } = ring.encrypt(JSON.stringify(current), scope);
  await tx.execute(sql`select app.set_integration_secret(${integrationId}::uuid, ${ciphertext}::text, ${keyVersion}::smallint, ${expiresAt ? expiresAt.toISOString() : null}::timestamptz)`);
  return Object.keys(current);
}

/** Re-encrypt an integration's secrets with the newest key, touching nothing else (expiry is kept). Returns false if nothing was updated. */
export async function reencryptSecret(tx: Tx, ring: Keyring, integrationId: string): Promise<boolean> {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${integrationId}::text, 0))`);
  const scope = await scopeOf(tx, integrationId);
  if (!scope) return false;
  const current = await readSecrets(tx, ring, integrationId);
  if (current === null) return false;
  const { ciphertext, keyVersion } = ring.encrypt(JSON.stringify(current), scope);
  const r = await tx.execute(sql`select app.reencrypt_secret(${integrationId}::uuid, ${ciphertext}::text, ${keyVersion}::smallint) as ok`);
  return (r.rows[0] as { ok: boolean }).ok === true;
}
