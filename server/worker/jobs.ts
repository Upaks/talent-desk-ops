import { createClient } from "@supabase/supabase-js";
import { sql } from "drizzle-orm";
import { withWorker } from "../tenant/tenant";
import type { Keyring } from "../secrets/keyring";
import { readSecrets, reencryptSecret } from "../secrets/store";
import { applyImport, fetchExternalContacts, planImport } from "../integrations/crm-import";
import type { ExternalApis } from "../integrations/external-apis";

export type Bucket = "resumes" | "contracts";
export interface StoredObject { path: string; createdAt: Date }
/** Storage administration (service credentials). Tests replace it. */
export interface StorageAdmin {
  list(bucket: Bucket): AsyncIterable<StoredObject>;
  remove(bucket: Bucket, paths: string[]): Promise<void>;
}

export function supabaseStorageAdmin(url = process.env.SUPABASE_URL, key = process.env.SUPABASE_SERVICE_ROLE_KEY): StorageAdmin {
  const client = () => {
    if (!url || !key) throw new Error("storage is not configured");
    return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } }).storage;
  };
  return {
    async *list(bucket) {
      const b = client().from(bucket);
      // layout is <workspace id>/<file>: walk the folders, a page at a time
      for (let fo = 0; ; fo += 100) {
        const { data: folders, error } = await b.list("", { limit: 100, offset: fo });
        if (error) throw new Error("storage list failed");
        for (const f of folders ?? []) {
          if (f.id) continue; // a loose file at the top level is not ours: never touched
          for (let o = 0; ; o += 100) {
            const { data: files, error: e2 } = await b.list(f.name, { limit: 100, offset: o });
            if (e2) throw new Error("storage list failed");
            for (const x of files ?? []) if (x.id) yield { path: `${f.name}/${x.name}`, createdAt: new Date(x.created_at ?? Date.now()) };
            if ((files?.length ?? 0) < 100) break;
          }
        }
        if ((folders?.length ?? 0) < 100) break;
      }
    },
    async remove(bucket, paths) { const { error } = await client().from(bucket).remove(paths); if (error) throw new Error("storage remove failed"); },
  };
}

export interface SweepResult { checked: number; deleted: number; wouldDelete: number; skippedYoung: number; aborted: boolean; failedBatches: number }

/**
 * Delete stored files that nothing refers to any more (abandoned uploads, files of erased candidates).
 * Safety rails: files younger than a day are left alone (an upload may still be waiting for its form to be submitted);
 * at most `maxDeletes` per run; and if most of what it sees looks unreferenced, it stops and deletes nothing
 * (that pattern means we are looking at the wrong database, not at garbage).
 */
export async function sweepStorage(d: { storage: StorageAdmin; now?: number; minAgeMs?: number; maxDeletes?: number; dryRun?: boolean }): Promise<Record<Bucket, SweepResult>> {
  const now = d.now ?? Date.now(), minAge = d.minAgeMs ?? 24 * 3600_000, cap = d.maxDeletes ?? 500;
  const out = {} as Record<Bucket, SweepResult>;
  for (const bucket of ["resumes", "contracts"] as Bucket[]) {
    const r: SweepResult = { checked: 0, deleted: 0, wouldDelete: 0, skippedYoung: 0, aborted: false, failedBatches: 0 };
    out[bucket] = r;
    const doomed: string[] = [];
    let batch: string[] = [];
    const flush = async () => {
      if (!batch.length) return;
      const orphans = await withWorker(null, async (tx) =>
        ((await tx.execute(sql`select app.unreferenced_paths(${bucket}::text, (select array_agg(x) from jsonb_array_elements_text(${JSON.stringify(batch)}::jsonb) x)) as p`)).rows[0] as { p: string[] }).p);
      doomed.push(...orphans);
      batch = [];
    };
    for await (const o of d.storage.list(bucket)) {
      if (now - o.createdAt.getTime() < minAge) { r.skippedYoung++; continue; }
      r.checked++; batch.push(o.path);
      if (batch.length >= 500) await flush();
    }
    await flush();
    // many unreferenced files = we are probably looking at the wrong database; a small bucket where NOTHING is referenced is the same signal
    if ((r.checked >= 50 && doomed.length / r.checked > 0.5) || (r.checked >= 5 && doomed.length === r.checked)) { r.aborted = true; continue; }
    const victims = doomed.slice(0, cap);
    r.wouldDelete = victims.length;
    if (d.dryRun) continue;
    for (let i = 0; i < victims.length; i += 100) {
      // check again just before deleting: a file may have been attached to a candidate while we were listing
      const chunk = victims.slice(i, i + 100);
      try {
        const still = await withWorker(null, async (tx) =>
          ((await tx.execute(sql`select app.unreferenced_paths(${bucket}::text, (select array_agg(x) from jsonb_array_elements_text(${JSON.stringify(chunk)}::jsonb) x)) as p`)).rows[0] as { p: string[] }).p);
        if (still.length) { await d.storage.remove(bucket, still); r.deleted += still.length; }
      } catch { r.failedBatches++; console.error("[worker] storage remove failed for one batch"); }
    }
  }
  return out;
}

/**
 * Re-encrypt every stored secret that is not on the newest key (run after adding a key to ENCRYPTION_KEYS).
 * A row that fails is set aside for 6 hours so it cannot block the healthy ones; the failure count is the alert to watch.
 */
export async function reencryptSecrets(d: { keyring: Keyring; limit?: number }): Promise<{ done: number; failed: number }> {
  const rows = await withWorker(null, async (tx) =>
    (await tx.execute(sql`select account_id, integration_id from app.secrets_not_on_version(${d.keyring.currentVersion}::smallint, ${d.limit ?? 100}::int)`)).rows as { account_id: string; integration_id: string }[]);
  let done = 0, failed = 0;
  for (const r of rows) {
    try {
      const ok = await withWorker(r.account_id, (tx) => reencryptSecret(tx, d.keyring, r.integration_id));
      if (!ok) throw new Error("nothing updated");
      done++;
    } catch (e) {
      failed++; console.error("re-encrypt failed:", (e as { name?: string })?.name ?? "error");
      await withWorker(r.account_id, (tx) => tx.execute(sql`select app.note_reencrypt_failure(${r.integration_id}::uuid)`)).catch(() => {});
    }
  }
  return { done, failed };
}

/** Automatic import for integrations that switched it on: only fills empty fields of existing candidates, never creates people. */
export async function autoSyncIntegrations(d: { keyring: Keyring; apis: ExternalApis; limit?: number }): Promise<{ synced: number; failed: number }> {
  const due = await withWorker(null, async (tx) =>
    (await tx.execute(sql`select account_id, integration_id, provider from app.worker_due_integrations(${d.limit ?? 20}::int)`)).rows as { account_id: string; integration_id: string; provider: "ghl" | "airtable" }[]);
  let synced = 0, failed = 0;
  for (const x of due) {
    const fail = (text: string) => withWorker(x.account_id, (tx) => tx.execute(sql`select app.record_sync_result(${x.integration_id}::uuid, false, ${text}::text)`)).catch(() => {});
    try {
      const integ = await withWorker(x.account_id, async (tx) => {
        const row = (await tx.execute(sql`select config from app.integrations where id = ${x.integration_id}::uuid and account_id = ${x.account_id}::uuid`)).rows[0] as { config: any } | undefined;
        return row ? { config: row.config, secrets: (await readSecrets(tx, d.keyring, x.integration_id)) ?? {} } : null;
      });
      if (!integ?.secrets.apiKey || (x.provider === "airtable" && !integ.config?.baseId)) { await fail("Automatic import needs the saved key and settings"); failed++; continue; }
      let contacts;
      try { contacts = await withTimeout(fetchExternalContacts(d.apis, x.provider, integ.secrets, integ.config, 300), 60_000); } // outside any transaction
      catch { await fail("The service could not be reached"); failed++; continue; }
      await withWorker(x.account_id, async (tx) => {
        await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${"import:" + x.integration_id}::text, 0))`);
        const still = (await tx.execute(sql`select 1 from app.integrations where id = ${x.integration_id}::uuid and is_enabled and status = 'connected'`)).rows.length;
        if (!still) return; // switched off while we were fetching
        const plan = await planImport(tx, x.account_id, x.provider, contacts);
        const done = await applyImport(tx, x.account_id, x.provider, plan, { createIds: new Set(), jobId: null });
        await tx.execute(sql`select app.record_sync_result(${x.integration_id}::uuid, true, ${`Automatic import: ${done.updated} updated`}::text)`);
        await tx.execute(sql`insert into app.audit_log (account_id, action, entity_type, entity_id, metadata) values (${x.account_id}::uuid, 'integration.auto_import', 'integration', ${x.integration_id}::uuid, ${JSON.stringify({ updated: done.updated })}::jsonb)`);
      });
      synced++;
    } catch (e) { failed++; console.error("auto import failed:", (e as { name?: string })?.name ?? "error"); await fail("Automatic import failed"); }
  }
  return { synced, failed };
}

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  let t: NodeJS.Timeout;
  return Promise.race([p, new Promise<never>((_, rej) => { t = setTimeout(() => rej(new Error("timed out")), ms); })]).finally(() => clearTimeout(t));
}
