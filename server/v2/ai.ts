import { Router, type RequestHandler } from "express";
import axios from "axios";
import { and, eq, sql } from "drizzle-orm";
import { candidates, jobs } from "../../shared/app-schema";
import { withTenant, withWorker } from "../tenant/tenant";
import type { Keyring } from "../secrets/keyring";
import { readSecrets } from "../secrets/store";
import { assertSafeHttpsUrl, safeHttpsAgent } from "../security/url-guard";
import { requireRole } from "../auth2/authenticate";
import { DEFAULT_MODEL, aiFailure, modelOk, parseResumeText, scoreMatch, type AiClient } from "../ai/resume-ai";
import type { FileStore } from "./resume-store";
import { audit, ctxOf, h, notFound, uuidSchema } from "./http";

export interface AiDeps {
  authenticate: RequestHandler; requireTenant: RequestHandler; rateLimit: RequestHandler;
  keyring: Keyring; ai: AiClient; resumeStore: FileStore; extractText: (pdf: Buffer) => Promise<string>;
  /** AI calls per workspace per hour. */
  hourlyBudget?: number;
  /** Per person per hour. */
  userBudget?: number;
}

/** The workspace's OpenRouter key and model, or null when AI is not connected. */
export async function workspaceAiKey(keyring: Keyring, accountId: string) {
  return withWorker(accountId, async (tx) => {
    const row = (await tx.execute(sql`select id, config from app.integrations where account_id = ${accountId}::uuid and provider = 'openrouter' and user_id is null and is_enabled and status = 'connected'`)).rows[0] as { id: string; config: any } | undefined;
    if (!row) return null;
    const apiKey = (await readSecrets(tx, keyring, row.id))?.apiKey;
    return apiKey ? { apiKey, model: modelOk(row.config?.model) ? row.config.model : DEFAULT_MODEL } : null;
  });
}

const CAN_EDIT = requireRole(5);
const MAX_PDF = 10 * 1024 * 1024;

export function createAiRouter(d: AiDeps) {
  const r = Router();
  r.use(d.authenticate, d.requireTenant, CAN_EDIT, d.rateLimit);
  r.use((_req, res, next) => { res.set("Cache-Control", "no-store"); next(); });
  const budget = d.hourlyBudget ?? 200, userBudget = d.userBudget ?? 30;

  /** The workspace's own OpenRouter key. Recruiters use it without ever seeing it. */
  const aiKey = (accountId: string) => workspaceAiKey(d.keyring, accountId);
  /** Reserve one AI call before making it (failed calls cost money too). Counted by the database, so recruiters and parallel requests cannot slip past. */
  const reserve = (ctx: { userId: string; accountId: string }) =>
    withTenant(ctx, async (tx) => ((await tx.execute(sql`select app.ai_reserve(${budget}::int, ${userBudget}::int) as ok`)).rows[0] as { ok: boolean }).ok);
  const LIMIT_MSG = "The hourly AI limit was reached. Try again later.";

  async function pdfOf(accountId: string, c: { resumePath: string | null; resumeLink: string | null }): Promise<Buffer | null> {
    let buf: Buffer | null = null;
    if (c.resumePath) buf = c.resumePath.startsWith(`${accountId}/`) ? await d.resumeStore.get(c.resumePath) : null; // a stored path must live under this workspace
    else if (c.resumeLink) {
      await assertSafeHttpsUrl(c.resumeLink); // candidate-supplied link: public https hosts only
      const r2 = await axios.get(c.resumeLink, { responseType: "arraybuffer", timeout: 20_000, maxRedirects: 0, maxContentLength: MAX_PDF, httpsAgent: safeHttpsAgent, proxy: false, signal: AbortSignal.timeout(25_000) });
      buf = Buffer.from(r2.data);
    }
    return buf && buf.length <= MAX_PDF && buf.subarray(0, 5).toString("latin1") === "%PDF-" ? buf : null;
  }

  r.post("/candidates/:id/parse-resume", h(async (req, res) => {
    const id = uuidSchema.safeParse(req.params.id);
    if (!id.success) return notFound(res);
    const ctx = ctxOf(req);
    const key = await aiKey(ctx.accountId);
    if (!key) return res.status(400).json({ message: "Connect OpenRouter in Integrations first" });
    const cand = await withTenant(ctx, async (tx) => {
      return (await tx.select().from(candidates).where(and(eq(candidates.id, id.data), eq(candidates.accountId, ctx.accountId))))[0] ?? null;
    });
    if (!cand) return notFound(res);
    let pdf: Buffer | null;
    try { pdf = await pdfOf(ctx.accountId, cand); } catch { return res.status(400).json({ message: "The résumé could not be downloaded" }); }
    if (!pdf) return res.status(400).json({ message: "This candidate has no readable PDF résumé" });
    let text: string;
    try { text = await d.extractText(pdf); } catch { return res.status(422).json({ message: "The résumé text could not be read" }); }
    if (text.trim().length < 50) return res.status(422).json({ message: "The résumé has too little text to read" });
    if (!(await reserve(ctx))) return res.status(429).json({ message: LIMIT_MSG });
    let parsed;
    try { parsed = await parseResumeText(d.ai, key.apiKey, key.model, text); } // AI call: no database transaction open
    catch (e) { const f = aiFailure(e); console.error("resume parsing failed:", f.log); return res.status(502).json({ message: `Could not read this résumé. ${f.hint}` }); }
    await withTenant(ctx, async (tx) => {
      // facts the recruiter or candidate typed are never replaced: only empty fields are filled
      await tx.execute(sql`update app.candidates set
          skills = case when cardinality(skills) = 0 then coalesce((select array_agg(left(x, 60)) from jsonb_array_elements_text(${JSON.stringify(parsed.skills)}::jsonb) x), '{}'::text[]) else skills end,
          experience_years = coalesce(experience_years, ${parsed.experienceYears ?? null}::smallint),
          parsed_resume = coalesce(parsed_resume, '{}'::jsonb) || ${JSON.stringify({ parsed, parsedAt: new Date().toISOString() })}::jsonb
        where id = ${id.data}::uuid and account_id = ${ctx.accountId}::uuid`);
      await audit(tx, "ai.parse_resume", "candidate", id.data, { model: key.model });
    });
    res.json({ parsed, emailMatchesCandidate: parsed.email ? parsed.email.toLowerCase() === cand.email.toLowerCase() : null });
  }));

  r.post("/candidates/:id/match", h(async (req, res) => {
    const id = uuidSchema.safeParse(req.params.id);
    if (!id.success) return notFound(res);
    const ctx = ctxOf(req);
    const key = await aiKey(ctx.accountId);
    if (!key) return res.status(400).json({ message: "Connect OpenRouter in Integrations first" });
    const data = await withTenant(ctx, async (tx) => {
      const c = (await tx.select().from(candidates).where(and(eq(candidates.id, id.data), eq(candidates.accountId, ctx.accountId))))[0];
      if (!c) return null;
      const j = c.jobId ? (await tx.select().from(jobs).where(and(eq(jobs.id, c.jobId), eq(jobs.accountId, ctx.accountId))))[0] : null;
      return { c, j };
    });
    if (!data) return notFound(res);
    if (!data.j) return res.status(400).json({ message: "This candidate is not attached to a job" });
    const summary = typeof (data.c.parsedResume as any)?.parsed?.summary === "string" ? (data.c.parsedResume as any).parsed.summary : undefined;
    if (!(await reserve(ctx))) return res.status(429).json({ message: LIMIT_MSG });
    let m;
    try { m = await scoreMatch(d.ai, key.apiKey, key.model, { name: data.c.name, skills: data.c.skills, experienceYears: data.c.experienceYears, summary },
      { title: data.j.title, skills: data.j.skills, employmentType: data.j.employmentType, department: data.j.department, description: data.j.description }); }
    catch (e) { const f = aiFailure(e); console.error("match scoring failed:", f.log); return res.status(502).json({ message: `Could not score this candidate. ${f.hint}` }); }
    await withTenant(ctx, async (tx) => {
      await tx.execute(sql`update app.candidates set match_score = ${m.score}::smallint,
          parsed_resume = coalesce(parsed_resume, '{}'::jsonb) || ${JSON.stringify({ match: { ...m, at: new Date().toISOString() } })}::jsonb
        where id = ${id.data}::uuid and account_id = ${ctx.accountId}::uuid`);
      await audit(tx, "ai.match", "candidate", id.data, { score: m.score });
    });
    res.json(m);
  }));
  return r;
}
