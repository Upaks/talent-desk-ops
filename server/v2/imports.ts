import { Router, type RequestHandler } from "express";
import multer from "multer";
import { and, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { jobs } from "../../shared/app-schema";
import { withTenant, type Tx } from "../tenant/tenant";
import { requireRole } from "../auth2/authenticate";
import type { Keyring } from "../secrets/keyring";
import { googleAccessToken } from "../integrations/google-token";
import { applyImport, MAX_CREATES, planImport, type ImportProvider } from "../integrations/crm-import";
import { FIELDS, parseCsv, rowsToContacts, suggestMapping, TABLE_LIMITS, TableError, validateMapping, type Mapping } from "../integrations/tabular-import";
import { ProviderError, type GoogleApi } from "./calendar-providers";
import { audit, badRequest, ctxOf, h } from "./http";

export interface ImportsDeps { authenticate: RequestHandler; requireTenant: RequestHandler; rateLimit: RequestHandler; keyring: Keyring; google: GoogleApi }

const mappingSchema = z.record(z.enum(FIELDS), z.number().int().min(0).max(TABLE_LIMITS.maxCols - 1)).default({});
const execFields = {
  createNew: z.boolean().default(false),
  selectedIds: z.array(z.string().min(1).max(100)).max(MAX_CREATES).default([]),
  selectAll: z.boolean().default(false),
  jobId: z.string().uuid().nullable().optional(),
  planHash: z.string().regex(/^[0-9a-f]{32}$/).optional(), // required to execute (checked in finish)
};
const sheetsSchema = z.object({ spreadsheet: z.string().trim().min(10).max(300), tab: z.string().trim().min(1).max(100).optional(), mapping: mappingSchema, ...execFields }).strict();
// a file upload sends everything as text fields; this reads them back into the same shape
const csvFields = z.object({
  mapping: z.string().max(2000).optional(), createNew: z.string().optional(), selectedIds: z.string().max(30_000).optional(),
  selectAll: z.string().optional(), jobId: z.string().optional(), planHash: z.string().optional(),
}).strict();

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: TABLE_LIMITS.maxBytes, files: 1, fields: 8, fieldSize: 30_000 } });

const sheetId = (s: string): string | null => {
  const m = /^https:\/\/docs\.google\.com\/spreadsheets\/d\/([A-Za-z0-9_-]{20,100})(?:[/?#]|$)/.exec(s) ?? /^([A-Za-z0-9_-]{20,100})$/.exec(s);
  return m ? m[1] : null;
};

/** Bring candidates in from a CSV file or a Google Sheet (one way: HireOS only ever reads). Workspace admin/ceo/coo only. */
export function createImportsRouter(d: ImportsDeps) {
  const r = Router();
  const needAal2: RequestHandler = (req, res, next) => (req.auth?.aal === "aal2" ? next() : res.status(403).json({ message: "Confirm with your authenticator app first", code: "mfa_required" }));
  r.use(d.authenticate, d.requireTenant, requireRole(3), needAal2, d.rateLimit);
  r.use((_req, res, next) => { res.set("Cache-Control", "no-store"); next(); });

  type Exec = { createNew: boolean; selectedIds: string[]; selectAll: boolean; jobId?: string | null; planHash?: string };
  async function finish(req: any, res: any, mode: "preview" | "execute", provider: ImportProvider, table0: string[][], mappingIn: Mapping, ex: Exec, extraTruncated: boolean) {
    const ctx = ctxOf(req);
    const table = table0.filter((row) => row.some((c) => String(c).trim() !== "")); // blank lines (including a blank first row) are ignored
    if (table.length < 2) return res.status(400).json({ message: "No rows found. The first row must be the column titles, followed by the people." });
    const headers = table[0].slice(0, TABLE_LIMITS.maxCols).map((x) => String(x).slice(0, 100));
    let data = table.slice(1); let truncated = extraTruncated;
    if (data.length > TABLE_LIMITS.maxRows) { data = data.slice(0, TABLE_LIMITS.maxRows); truncated = true; }
    const mapping: Mapping = Object.keys(mappingIn).length ? mappingIn : suggestMapping(headers);
    const bad = validateMapping(mapping, headers.length);
    if (bad) {
      if (mode === "execute") return res.status(400).json({ message: bad });
      return res.json({ ready: false, message: bad, headers, mapping, sampleRows: data.slice(0, 3).map((x) => x.slice(0, headers.length).map((c) => String(c).slice(0, 100))) });
    }
    if (mode === "execute" && ex.jobId) {
      const okJob = await withTenant(ctx, async (tx) => (await tx.select({ id: jobs.id }).from(jobs).where(and(eq(jobs.id, ex.jobId!), eq(jobs.accountId, ctx.accountId)))).length > 0);
      if (!okJob) return res.status(400).json({ message: "That job was not found" });
    }
    const { contacts, droppedNoName, duplicatesInFile } = rowsToContacts(data, mapping);
    const out = await withTenant(ctx, async (tx) => {
      if (mode === "execute") await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${"import:" + provider + ":" + ctx.accountId}::text, 0))`);
      const plan = await planImport(tx, ctx.accountId, provider, contacts);
      if (mode === "preview") return { ready: true, headers, mapping, rowCount: data.length, droppedNoName, duplicatesInFile, maxCreates: MAX_CREATES, ...plan.summary, truncated, planHash: plan.hash, itemsTotal: plan.items.length, itemsTruncated: plan.items.length > 300, items: plan.items.slice(0, 300) };
      if (ex.planHash !== plan.hash) return "changed" as const; // no matching preview, no import
      const createIds = new Set(ex.createNew ? plan.items.filter((i) => i.action === "create" && (ex.selectAll || ex.selectedIds.includes(i.externalId))).map((i) => i.externalId) : []);
      const done = await applyImport(tx, ctx.accountId, provider, plan, { createIds, jobId: ex.jobId ?? null });
      await audit(tx, "import." + provider, "import", ctx.accountId, { ...done, rows: data.length });
      return { ...done, ...plan.summary, droppedNoName, duplicatesInFile, truncated };
    });
    if (out === "changed") return res.status(409).json({ message: "The data changed since the preview. Preview again before importing." });
    return res.json(out);
  }

  const csvRoute = (mode: "preview" | "execute"): RequestHandler[] => [
    (req, res, next) => upload.single("file")(req, res, (e) => e ? res.status(400).json({ message: e.code === "LIMIT_FILE_SIZE" ? "That file is too large (limit about 1.5 MB)." : "The upload could not be read." }) : next()),
    h(async (req, res) => {
      const f = csvFields.safeParse(req.body ?? {});
      if (!f.success) return badRequest(res, f.error);
      const file = (req as any).file as { buffer: Buffer } | undefined;
      if (!file || !file.buffer.length) return res.status(400).json({ message: "Choose a CSV file first." });
      if (file.buffer.includes(0)) return res.status(400).json({ message: "That does not look like a CSV text file. Export it as CSV and try again." });
      let parsed;
      try {
        const json = <T,>(s: string | undefined, schema: z.ZodType<T>, fallback: T): T | null => { if (!s) return fallback; try { const v = schema.safeParse(JSON.parse(s)); return v.success ? v.data : null; } catch { return null; } };
        const mapping = json(f.data.mapping, mappingSchema, {}), selectedIds = json(f.data.selectedIds, z.array(z.string().min(1).max(100)).max(MAX_CREATES), []);
        if (mapping === null || selectedIds === null) return res.status(400).json({ message: "Invalid request" });
        const jobId = f.data.jobId ? z.string().uuid().safeParse(f.data.jobId) : null;
        if (jobId && !jobId.success) return res.status(400).json({ message: "Invalid request" });
        if (f.data.planHash && !/^[0-9a-f]{32}$/.test(f.data.planHash)) return res.status(400).json({ message: "Invalid request" });
        parsed = { table: parseCsv(file.buffer.toString("utf8")), mapping: mapping as Mapping, ex: { createNew: f.data.createNew === "true", selectAll: f.data.selectAll === "true", selectedIds, jobId: jobId?.success ? jobId.data : null, planHash: f.data.planHash } };
      } catch (e) {
        if (e instanceof TableError) return res.status(400).json({ message: e.message });
        throw e;
      }
      return finish(req, res, mode, "csv", parsed.table, parsed.mapping, parsed.ex, false);
    }),
  ];
  r.post("/csv/preview", ...csvRoute("preview"));
  r.post("/csv/execute", ...csvRoute("execute"));

  const sheetsRoute = (mode: "preview" | "execute"): RequestHandler => h(async (req, res) => {
    const b = sheetsSchema.safeParse(req.body ?? {});
    if (!b.success) return badRequest(res, b.error);
    const id = sheetId(b.data.spreadsheet);
    if (!id) return res.status(400).json({ message: "Paste the full address of the Google Sheet (it starts with https://docs.google.com/spreadsheets/)." });
    const ctx = ctxOf(req);
    // the person's own read-only Google connection; the token may be refreshed here, the sheet itself is read with no database transaction open
    let token: string | null = null; let integ: string | null = null;
    try {
      token = await withTenant(ctx, async (tx: Tx) => {
        const row = (await tx.execute(sql`select id from app.integrations where account_id = ${ctx.accountId}::uuid and user_id = ${ctx.userId}::uuid and provider = 'google-sheets' and status = 'connected' and is_enabled`)).rows[0] as { id: string } | undefined;
        if (!row) return null;
        integ = row.id;
        return googleAccessToken(tx, { keyring: d.keyring, google: d.google }, row.id);
      });
    } catch (e) {
      if (!(e instanceof ProviderError)) throw e; // a database problem is not a Google problem
      return res.status(502).json({ message: "Google did not accept the saved connection. Connect Google Sheets again and retry." });
    }
    if (!token) return res.status(400).json({ message: "Connect Google Sheets first." });
    let table: string[][];
    try { table = await d.google.sheetValues(token, id, b.data.tab, TABLE_LIMITS.maxRows + 2, TABLE_LIMITS.maxCols); }
    catch (e) {
      const st = (e as { status?: number })?.status;
      if (st === 401) { await withTenant(ctx, (tx) => tx.execute(sql`update app.integrations set status = 'error', last_error = 'Google rejected the saved connection', last_error_at = now() where id = ${integ}::uuid and account_id = ${ctx.accountId}::uuid`)).catch(() => {}); return res.status(502).json({ message: "Google rejected the saved connection. Connect Google Sheets again." }); }
      if (st === 429) return res.status(429).json({ message: "Google asked us to slow down. Wait a minute and try again." });
      if (st === 413) return res.status(400).json({ message: "That sheet is too large to read. Use fewer rows or columns, or import a CSV file." });
      if (st === 403) return res.status(400).json({ message: "Google refused access. Check that your Google account can view this sheet; if it can, connect Google Sheets again." });
      if (st === 404) return res.status(400).json({ message: "That sheet was not found. Check the address." });
      if (st === 400) return res.status(400).json({ message: "That tab or range could not be read. Check the tab name." });
      return res.status(502).json({ message: "Google could not be reached. Try again shortly." });
    }
    const extra = table.length > TABLE_LIMITS.maxRows + 1;
    return finish(req, res, mode, "google-sheets", table, b.data.mapping as Mapping, b.data, extra);
  });
  r.post("/sheets/preview", sheetsRoute("preview"));
  r.post("/sheets/execute", sheetsRoute("execute"));
  return r;
}
