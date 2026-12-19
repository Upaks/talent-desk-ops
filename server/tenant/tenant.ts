/**
 * The ONLY way request code reaches the application database.
 *
 *  - withTenant(ctx, fn): opens a transaction as hireos_app (NOBYPASSRLS), installs the signed
 *    {user, account} context with transaction-local settings, runs fn, commits. Row-level security
 *    and the signed context do the rest. No raw pool or db handle is exported.
 *  - withPublic(fn): hireos_public, no context, for the few unauthenticated flows (they call
 *    SECURITY DEFINER functions such as app.public_apply).
 *  - withWorker(accountId, fn): hireos_worker acting for one tenant (background jobs).
 *
 * Network calls (email, AI, Slack) must happen outside fn: the transaction holds a connection.
 * The tx handle dies when fn returns: a late or un-awaited query throws instead of running on a
 * connection that now belongs to another request.
 */
import { AsyncLocalStorage } from "node:async_hooks";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { Pool, type PoolClient, type PoolConfig } from "pg";
import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import * as schema from "../../shared/app-schema";
import { parseSigningKey, signContext, type DbRole, type TenantContext } from "./context";

export type Tx = NodePgDatabase<typeof schema>;

type Kind = "app" | "public" | "worker";
const ENV: Record<Kind, string> = { app: "APP_DATABASE_URL", public: "PUBLIC_DATABASE_URL", worker: "WORKER_DATABASE_URL" };
const ROLE: Record<Kind, DbRole> = { app: "hireos_app", public: "hireos_public", worker: "hireos_worker" };

interface Store { tx: Tx; live: () => boolean }
const pools = new Map<Kind, Pool>();
const verified = new Map<Kind, Promise<void>>();
const als = new AsyncLocalStorage<Store>();
let signingKey: Buffer | null = null;

function isLocalHost(host: string): boolean {
  return ["localhost", "127.0.0.1", "::1", "host.docker.internal"].includes(host);
}

/** Build the pool config from explicit parts so nothing in the URL's query string can weaken TLS or redirect the host. */
function poolConfig(kind: Kind): PoolConfig {
  const raw = process.env[ENV[kind]];
  if (!raw) throw new Error(`${ENV[kind]} is not set`);
  let url: URL;
  try { url = new URL(raw); } catch { throw new Error(`${ENV[kind]} is malformed`); }
  for (const k of Array.from(url.searchParams.keys())) {
    if (/^(ssl|host|hostaddr|options|sslrootcert)/i.test(k)) throw new Error(`${ENV[kind]} must not contain a "${k}" parameter (TLS is configured by the app)`);
  }
  const host = url.hostname.replace(/^\[|\]$/g, "");
  let ssl: PoolConfig["ssl"] = false;
  if (!isLocalHost(host)) {
    let ca: string | undefined;
    if (process.env.SUPABASE_CA_CERT) ca = process.env.SUPABASE_CA_CERT.replace(/\\n/g, "\n");
    else if (existsSync(resolve(process.cwd(), "prod-ca-2021.crt"))) ca = readFileSync(resolve(process.cwd(), "prod-ca-2021.crt"), "utf8");
    else throw new Error("Supabase CA certificate not found: place prod-ca-2021.crt in the project root or set SUPABASE_CA_CERT");
    ssl = { ca, rejectUnauthorized: true };
  }
  return {
    host, port: url.port ? Number(url.port) : 5432,
    user: decodeURIComponent(url.username), password: decodeURIComponent(url.password),
    database: decodeURIComponent(url.pathname.replace(/^\//, "")) || "postgres",
    ssl, max: kind === "app" ? 10 : 4, idleTimeoutMillis: 30_000, connectionTimeoutMillis: 10_000,
  };
}

function getPool(kind: Kind): Pool {
  let pool = pools.get(kind);
  if (!pool) {
    pool = new Pool(poolConfig(kind));
    pool.on("error", (e) => console.error(`[db:${kind}] idle client error: ${e.message}`));
    pools.set(kind, pool);
  }
  return pool;
}

function key(): Buffer {
  return (signingKey ??= parseSigningKey(process.env.CONTEXT_SIGNING_KEY));
}

/**
 * Every pool must connect as exactly its expected role, which must hold no privileged attribute or
 * membership (a BYPASSRLS or definer-member role would silently disable every policy). Checked once per pool, before first use.
 */
async function verifyRole(kind: Kind): Promise<void> {
  const r = await getPool(kind).query(`
    select current_user as u, session_user as s, r.rolsuper, r.rolbypassrls, r.rolcreaterole, r.rolcreatedb, r.rolreplication,
           pg_has_role(current_user, 'hireos_definer', 'member') as definer_member,
           pg_has_role(current_user, 'postgres', 'member') as postgres_member,
           has_table_privilege(current_user, 'app.context_keys', 'select') as reads_keys
      from pg_roles r where r.rolname = current_user`);
  const x = r.rows[0];
  const bad = !x || x.u !== ROLE[kind] || x.s !== ROLE[kind] || x.rolsuper || x.rolbypassrls || x.rolcreaterole ||
    x.rolcreatedb || x.rolreplication || x.definer_member || x.postgres_member || x.reads_keys;
  if (bad) throw new Error(`${ENV[kind]} must connect as ${ROLE[kind]} with no privileged attributes or memberships (got ${x?.u ?? "unknown"})`);
}

function ensureVerified(kind: Kind): Promise<void> {
  let p = verified.get(kind);
  if (!p) {
    p = verifyRole(kind);
    verified.set(kind, p);
    p.catch(() => verified.delete(kind)); // retry on the next call, but this call still fails
  }
  return p;
}

async function run<T>(kind: Kind, ctx: TenantContext | null, fn: (tx: Tx) => Promise<T>): Promise<T> {
  if (als.getStore()) throw new Error("nested database transaction: pass the tx you already have");
  await ensureVerified(kind);
  const client: PoolClient = await getPool(kind).connect();
  const onError = () => { /* a killed backend must not crash the process; the query that was running will reject */ };
  client.on("error", onError);
  let live = true;
  let destroy = false;
  // drizzle gets a proxy whose query() refuses to run once the transaction has ended; the real client is never altered
  const guarded = new Proxy(client, {
    get(target, prop) {
      if (prop === "query") {
        return (...a: unknown[]) => {
          if (!live) throw new Error("tenant transaction used after it ended");
          return (target.query as (...x: unknown[]) => unknown)(...a);
        };
      }
      const v = Reflect.get(target, prop, target);
      return typeof v === "function" ? v.bind(target) : v;
    },
  });
  try {
    await client.query("BEGIN");
    if (ctx) {
      const s = signContext(ctx, key(), ROLE[kind]);
      // transaction-local (is_local = true): nothing can leak to the next user of a pooled connection
      await client.query(
        "select set_config('app.user_id', $1, true), set_config('app.account_id', $2, true), set_config('app.ctx_exp', $3, true), set_config('app.ctx_sig', $4, true)",
        [s.user, s.account, s.exp, s.sig],
      );
    }
    const tx = drizzle(guarded, { schema });
    const out = await als.run({ tx, live: () => live }, () => fn(tx));
    await client.query("COMMIT");
    live = false;
    // wipe any session-level state set during the request (SET, set_config(...,false)) before the connection is reused
    await client.query("DISCARD ALL");
    return out;
  } catch (e) {
    live = false;
    destroy = true;
    try { await client.query("ROLLBACK"); } catch { /* connection is being discarded */ }
    throw e;
  } finally {
    live = false;
    client.removeListener("error", onError);
    client.release(destroy ? true : undefined);
  }
}

/** Authenticated request: both ids come from the verified session and a membership lookup, never from the client. */
export function withTenant<T>(ctx: TenantContext, fn: (tx: Tx) => Promise<T>): Promise<T> {
  return run("app", ctx, fn);
}

/** Unauthenticated flows. Only SECURITY DEFINER functions are reachable. */
export function withPublic<T>(fn: (tx: Tx) => Promise<T>): Promise<T> {
  return run("public", null, fn);
}

/** Background worker acting for one tenant (no user). */
export function withWorker<T>(accountId: string | null, fn: (tx: Tx) => Promise<T>): Promise<T> {
  return run("worker", { userId: null, accountId }, fn);
}

/** The transaction opened by the enclosing withTenant/withPublic/withWorker; throws if there is none or it already ended. */
export function currentTx(): Tx {
  const s = als.getStore();
  if (!s || !s.live()) throw new Error("no active tenant transaction: wrap this call in withTenant()");
  return s.tx;
}

/** Startup assertion: verify the roles (and the signing key) before serving traffic. */
export async function assertDatabaseRolesSafe(kinds: Kind[] = ["app"]): Promise<void> {
  for (const kind of kinds) await ensureVerified(kind);
  key();
}

export async function closeDatabasePools(): Promise<void> {
  await Promise.all(Array.from(pools.values()).map((p) => p.end()));
  pools.clear();
  verified.clear();
}
