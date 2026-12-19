import "dotenv/config";
import { assertDatabaseRolesSafe, closeDatabasePools } from "../tenant/tenant";
import { parseKeyring } from "../secrets/keyring";
import { realExternalApis } from "../integrations/external-apis";
import { sql } from "drizzle-orm";
import { withWorker } from "../tenant/tenant";
import { realProviders } from "../v2/calendar-providers";
import { realSlackSender } from "../integrations/slack";
import { processOutbox } from "./outbox";
import { processWorkflows } from "./workflows";
import { autoSyncIntegrations, reencryptSecrets, supabaseStorageAdmin, sweepStorage } from "./jobs";

/**
 * Background worker: one small process beside the web app (run ONE copy). It talks to the database only as the
 * limited "hireos_worker" role. Jobs: storage cleanup (6-hourly), secret re-encryption after key rotation (10 min),
 * automatic CRM import (5 min check). Set WORKER_DRY_RUN=1 to log what the storage cleanup would delete without deleting.
 * Run with: npm run worker
 */
async function main() {
  const keyring = parseKeyring(process.env.ENCRYPTION_KEYS);
  await assertDatabaseRolesSafe(["worker"]);
  const storage = supabaseStorageAdmin();
  const apis = realExternalApis();
  const dryRun = process.env.WORKER_DRY_RUN === "1";
  let stopping = false;
  const running = new Set<string>();

  const every = (name: string, ms: number, firstMs: number, fn: () => Promise<unknown>) => {
    const tick = async () => {
      if (stopping || running.has(name)) return; // never overlap a job with itself
      running.add(name);
      try { const r = await fn(); console.log(`[worker] ${name}`, JSON.stringify(r)); }
      catch (e) { console.error(`[worker] ${name} failed:`, (e as { name?: string })?.name ?? "error"); }
      finally { running.delete(name); }
    };
    setTimeout(tick, firstMs).unref();
    return setInterval(tick, ms).unref();
  };

  const google = realProviders().google;
  every("outbox", 15_000, 10_000, () => processOutbox({ keyring, google, slack: realSlackSender }));
  every("workflows", 20_000, 12_000, () => processWorkflows());
  every("heartbeat", 30_000, 1_000, () => withWorker(null, (tx) => tx.execute(sql`select app.worker_beat('main')`)).then(() => "ok"));
  every("storage-sweep", 6 * 3600_000, 120_000, () => sweepStorage({ storage, dryRun }));
  every("reencrypt-secrets", 10 * 60_000, 30_000, () => reencryptSecrets({ keyring }));
  every("auto-import", 5 * 60_000, 60_000, () => autoSyncIntegrations({ keyring, apis }));
  // also done by pg_cron when available; running it here too is harmless and covers databases without pg_cron
  every("housekeeping", 3600_000, 90_000, () => withWorker(null, (tx) => tx.execute(sql`select app.housekeeping()`)).then(() => "ok"));
  console.log(`[worker] started${dryRun ? " (dry run)" : ""}`);

  const stop = async () => {
    stopping = true;
    console.log("[worker] stopping");
    for (let i = 0; i < 60 && running.size; i++) await new Promise((r) => setTimeout(r, 500));
    if (running.size) console.error("[worker] forced stop while running:", Array.from(running).join(", "));
    await closeDatabasePools();
    process.exit(0);
  };
  process.on("unhandledRejection", (e) => console.error("[worker] unhandled rejection:", (e as { name?: string })?.name ?? "error"));
  process.on("SIGTERM", stop); process.on("SIGINT", stop);
  setInterval(() => {}, 1 << 30); // keep the process alive
}
main().catch((e) => { console.error("[worker] cannot start:", e instanceof Error ? e.message : e); process.exit(1); });
