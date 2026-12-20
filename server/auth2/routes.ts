import { Router, type Request, type RequestHandler, type Response } from "express";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { sql } from "drizzle-orm";
import { z } from "zod";
import { randomBytes } from "node:crypto";
import type { AuthConfig } from "./config";
import { createAuthenticate } from "./authenticate";
import { clearSessionCookies, readSessionCookies, setSessionCookies, type SessionTokens } from "./cookies";
import { InvalidTokenError, type JwtVerifier } from "./jwt";
import type { TenantApi } from "./tenant-api";
import { withPublic, withTenant } from "../tenant/tenant";
import { displayName, nameProblem } from "../security/names";
import { accountExistsEmail, confirmAccountEmail, resetPasswordEmail } from "../email/system";

export interface Mailer { send(msg: { to: string; subject: string; text: string; html?: string }): Promise<void> }

export interface AuthRouterDeps {
  cfg: AuthConfig;
  verify: JwtVerifier;
  tenants: TenantApi;
  mailer: Mailer;
  /** Bot check for unauthenticated, account-creating endpoints. */
  verifyCaptcha: (token: string | undefined, ip: string | undefined) => Promise<boolean>;
  /** Per-IP throttle for login/register/invite endpoints. */
  rateLimit: RequestHandler;
  /** Roomy per-IP limit for session upkeep (refresh, switch/create workspace, MFA setup). */
  sessionLimit?: RequestHandler;
  /** Per-user limit for authenticator-code guesses and password changes. */
  userLimit?: RequestHandler;
  log?: (level: "info" | "warn" | "error", msg: string, meta?: Record<string, unknown>) => void;
}

const passwordSchema = z.string().min(12).max(128)
  .regex(/[A-Z]/, "uppercase").regex(/[a-z]/, "lowercase").regex(/[0-9]/, "digit").regex(/[^A-Za-z0-9]/, "symbol");
const emailSchema = z.string().trim().toLowerCase().email().max(320);
const nameSchema = displayName(200);
const GENERIC_LOGIN_ERROR = "Invalid email or password";

const noClient = { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } } as const;

function toTokens(s: { access_token: string; refresh_token: string; expires_in: number }): SessionTokens {
  return { accessToken: s.access_token, refreshToken: s.refresh_token, expiresIn: s.expires_in };
}

export function createAuthRouter(deps: AuthRouterDeps) {
  const { cfg } = deps;
  const log = deps.log ?? (() => {});
  const anon = (): SupabaseClient => createClient(cfg.supabaseUrl, cfg.anonKey, noClient);
  const admin = (): SupabaseClient => createClient(cfg.supabaseUrl, cfg.serviceKey, noClient);

  /** null = the refresh token is invalid/revoked (log out); throws on outages so a Supabase blip does not log everyone out. */
  async function refresh(rt: string): Promise<SessionTokens | null> {
    const { data, error } = await anon().auth.refreshSession({ refresh_token: rt });
    if (error) {
      if (typeof error.status === "number" && [400, 401, 403, 404, 422].includes(error.status)) return null;
      throw error;
    }
    return data.session ? toTokens(data.session) : null;
  }
  const baseDeps = { cfg, verify: deps.verify, refresh, tenants: deps.tenants };
  const authenticate = createAuthenticate(baseDeps);
  /** Session bootstrap/MFA routes: usable at aal1 (that is how a user reaches aal2) and immune to a stale workspace hint. */
  const sessionLim = deps.sessionLimit ?? deps.rateLimit;
  const perUser = deps.userLimit ?? deps.rateLimit;
  const lenient = createAuthenticate(baseDeps, { enforceMfa: false, ignoreWorkspaceHint: true });
  const optionalAuth = createAuthenticate(baseDeps, { optional: true, ignoreWorkspaceHint: true });

  /** Client acting as the signed-in user (needed for MFA calls). */
  async function userClient(req: Request): Promise<SupabaseClient> {
    const c = anon();
    const t = req.sessionTokens;
    if (!t?.refresh) throw new InvalidTokenError("session");
    const { error } = await c.auth.setSession({ access_token: t.access, refresh_token: t.refresh });
    if (error) throw new InvalidTokenError("session");
    return c;
  }
  /** supabase-js may rotate tokens during a call: persist whatever the client ended with so cookies never go stale. */
  async function syncCookies(c: SupabaseClient, res: Response) {
    const s = await c.auth.getSession();
    if (s.data.session) setSessionCookies(res, toTokens(s.data.session), cfg);
    return s.data.session;
  }

  /** profile + first workspace for self-serve owners. app_metadata is server-only (user_metadata is user-editable, so never trusted). */
  async function bootstrap(userId: string, userMeta: Record<string, unknown> | undefined, appMeta: Record<string, unknown> | undefined) {
    await deps.tenants.ensureProfile(userId, typeof userMeta?.full_name === "string" ? userMeta.full_name : null);
    const ws = typeof appMeta?.workspace_name === "string" ? appMeta.workspace_name.trim() : "";
    if (!ws) return;
    const m = await deps.tenants.listMemberships(userId);
    if (!m.length) await deps.tenants.createAccount(userId, ws.slice(0, 200));
    await admin().auth.admin.updateUserById(userId, { app_metadata: { workspace_name: null } }); // one-shot
  }

  async function sessionResponse(res: Response, session: { access_token: string; refresh_token: string; expires_in: number }, userMeta: Record<string, unknown> | undefined, appMeta: Record<string, unknown> | undefined, extra: Record<string, unknown> = {}) {
    const claims = await deps.verify(session.access_token);
    await bootstrap(claims.userId, userMeta, appMeta);
    const memberships = await deps.tenants.listMemberships(claims.userId);
    setSessionCookies(res, toTokens(session), cfg);
    res.json({ user: { id: claims.userId, email: claims.email }, memberships, aal: claims.aal, ...extra });
  }

  const r = Router();
  // Express 4 does not catch rejected promises from async handlers: route them to next(err)
  for (const m of ["get", "post", "put", "patch", "delete"] as const) {
    const orig = (r[m] as any).bind(r);
    (r as any)[m] = (path: string, ...hs: any[]) => orig(path, ...hs.map((h) => (typeof h === "function" && h.length < 4
      ? (req: Request, res: Response, next: (e?: unknown) => void) => { try { const p = h(req, res, next); if (p && typeof p.catch === "function") p.catch(next); } catch (e) { next(e); } }
      : h)));
  }

  // ---- self-serve owner registration ---------------------------------------------------------------
  // No password is accepted here: otherwise an attacker could register a victim's address with a password they know and
  // wait for the victim to click "confirm" (pre-hijacking). The auth user is created with a random unknown password; the
  // emailed link lets the mailbox owner choose the real one (POST /register/complete).
  const linkTypes = ["signup", "magiclink"] as const;
  // at most one "you already have an account" email per address per minute, and 3 per hour
  const existsMails = new Map<string, { n: number; first: number; last: number }>();
  function allowMail(map: Map<string, { n: number; first: number; last: number }>, key: string) {
    const now = Date.now(), t = map.get(key);
    if (t && (now - t.last < 60_000 || (now - t.first < 3_600_000 && t.n >= 3))) return false;
    const fresh = t && now - t.first < 3_600_000;
    map.set(key, { n: fresh ? t.n + 1 : 1, first: fresh ? t.first : now, last: now });
    if (map.size > 5000) map.forEach((v, k) => { if (now - v.first > 3_600_000) map.delete(k); });
    return true;
  }
  async function sendRegistrationLink(email: string, fullName: string, workspaceName: string) {
    const randomPw = randomBytes(32).toString("base64url") + "aA1!";
    let type: (typeof linkTypes)[number] = "signup";
    const created = await admin().auth.admin.createUser({
      email, password: randomPw, email_confirm: false,
      user_metadata: { full_name: fullName }, app_metadata: { workspace_name: workspaceName },
    });
    if (created.error || !created.data.user) {
      // existing address: only an UNCONFIRMED one gets a fresh link (its password is random, so re-sending is harmless)
      const id = (await withPublic((tx) => tx.execute(sql`select app.unconfirmed_user(${email}::text) as id`))).rows[0] as any;
      if (!id?.id) {
        // a confirmed account owns this address: tell its owner (and only them) instead of leaving them waiting for an email.
        // The page already answered everyone the same way, and this is throttled, so it can neither reveal nor be used to spam.
        const exists = (created.error as { code?: string; message?: string } | null)?.code === "email_exists" || /already (been )?registered|already exists/i.test(created.error?.message ?? "");
        if (!exists) { log("info", "register: address rejected"); return; }
        if (!allowMail(existsMails, email)) { log("info", "register: account-exists mail throttled"); return; }
        await deps.mailer.send({ to: email, ...accountExistsEmail({ signInUrl: `${cfg.appUrl}/auth`, resetUrl: `${cfg.appUrl}/auth/forgot` }) });
        log("info", "register: told the owner of an existing account");
        return;
      }
      type = "magiclink";
    }
    const link = type === "signup"
      ? await admin().auth.admin.generateLink({ type: "signup", email, password: randomPw })
      : await admin().auth.admin.generateLink({ type: "magiclink", email });
    const hashed = link.data?.properties?.hashed_token;
    if (link.error || !hashed) { log("error", "register: could not create link"); return; }
    const url = `${cfg.appUrl}/auth/complete?token_hash=${encodeURIComponent(hashed)}&type=${type}`;
    await deps.mailer.send({ to: email, ...confirmAccountEmail({ fullName, url }) });
  }

  r.post("/register", deps.rateLimit, async (req, res) => {
    const body = z.object({ email: emailSchema, fullName: nameSchema, workspaceName: nameSchema, captchaToken: z.string().optional() }).safeParse(req.body);
    if (!body.success) return res.status(400).json({ message: nameProblem(body.error) ?? "Please check the details and try again", fields: body.error.issues.map((i) => i.path.join(".")) });
    if (!(await deps.verifyCaptcha(body.data.captchaToken, req.ip))) return res.status(400).json({ message: "CAPTCHA verification failed" });
    // answer first, work afterwards: response time cannot reveal whether the address already exists
    res.status(202).json({ message: "If this email can be registered, a confirmation link has been sent." });
    setImmediate(() => {
      sendRegistrationLink(body.data.email, body.data.fullName, body.data.workspaceName)
        .catch((e) => log("error", "register failed", { error: (e as Error).message }));
    });
  });

  r.post("/register/complete", deps.rateLimit, async (req, res) => {
    const body = z.object({ tokenHash: z.string().regex(/^[A-Za-z0-9_.-]{8,300}$/), type: z.enum(linkTypes), password: passwordSchema }).safeParse(req.body);
    if (!body.success) return res.status(400).json({ message: "Please check the details and try again" });
    const bad = () => res.status(400).json({ message: "This link is not valid or has expired" });
    const { data, error } = await anon().auth.verifyOtp({ token_hash: body.data.tokenHash, type: body.data.type });
    if (error || !data.session || !data.user) return bad();
    const upd = await admin().auth.admin.updateUserById(data.user.id, { password: body.data.password });
    if (upd.error) { log("error", "register/complete: password set failed"); return res.status(500).json({ message: "Could not finish sign-up, please try again" }); }
    await sessionResponse(res, data.session, data.user.user_metadata, data.user.app_metadata);
  });

  // ---- forgot password -----------------------------------------------------------------------------
  // Same shape as registration: the answer never reveals whether the address has an account, and the work happens after
  // replying. The emailed link proves the mailbox is theirs; POST /reset-password then sets the new password.
  const resetMails = new Map<string, { n: number; first: number; last: number }>(); // per address: at most 3 an hour, 60 s apart
  async function sendResetLink(email: string) {
    const now = Date.now(), t = resetMails.get(email);
    if (t && (now - t.last < 60_000 || (now - t.first < 3_600_000 && t.n >= 3))) { log("info", "forgot-password: throttled"); return; }
    resetMails.set(email, { n: t && now - t.first < 3_600_000 ? t.n + 1 : 1, first: t && now - t.first < 3_600_000 ? t.first : now, last: now });
    if (resetMails.size > 5000) resetMails.forEach((v, k) => { if (now - v.first > 3_600_000) resetMails.delete(k); });
    const link = await admin().auth.admin.generateLink({ type: "recovery", email });
    const hashed = link.data?.properties?.hashed_token;
    // no such address, or one that never confirmed: say nothing (and send nothing)
    if (link.error || !hashed || !link.data?.user?.email_confirmed_at) { log("info", "forgot-password: no mail sent"); return; }
    const url = `${cfg.appUrl}/auth/reset?token_hash=${encodeURIComponent(hashed)}&type=recovery`;
    await deps.mailer.send({ to: email, ...resetPasswordEmail({ url }) });
  }
  r.post("/forgot-password", deps.rateLimit, async (req, res) => {
    const body = z.object({ email: emailSchema, captchaToken: z.string().optional() }).safeParse(req.body);
    if (!body.success) return res.status(400).json({ message: "Enter a valid email address" });
    if (!(await deps.verifyCaptcha(body.data.captchaToken, req.ip))) return res.status(400).json({ message: "CAPTCHA verification failed" });
    res.status(202).json({ message: "If an account exists for this address, a reset link has been sent." });
    setImmediate(() => { sendResetLink(body.data.email).catch((e) => log("error", "forgot-password failed", { error: (e as Error).message })); });
  });

  r.post("/reset-password", deps.rateLimit, async (req, res) => {
    const body = z.object({ tokenHash: z.string().regex(/^[A-Za-z0-9_.-]{8,300}$/), password: passwordSchema }).safeParse(req.body);
    if (!body.success) return res.status(400).json({ message: "Please check the details and try again" });
    const { data, error } = await anon().auth.verifyOtp({ token_hash: body.data.tokenHash, type: "recovery" });
    if (error || !data.session || !data.user) return res.status(400).json({ message: "This link is not valid or has expired" });
    const upd = await admin().auth.admin.updateUserById(data.user.id, { password: body.data.password });
    if (upd.error) { log("error", "reset-password: password set failed"); return res.status(500).json({ message: "Could not change the password. Request a new link and try again" }); }
    // everything signed in as this person (including the session this link just opened) ends: they sign in again with the new password
    let ended = await admin().auth.admin.signOut(data.session.access_token, "global").then((x) => !x.error, () => false);
    if (!ended) ended = await admin().auth.admin.signOut(data.session.access_token, "global").then((x) => !x.error, () => false); // one retry
    if (!ended) log("error", "reset-password: other sessions could not be ended", { userId: data.user.id });
    clearSessionCookies(res, cfg);
    res.json({ ok: true });
  });

  // ---- login (also used to re-authenticate before sensitive actions) --------------------------------
  r.post("/login", deps.rateLimit, async (req, res) => {
    const body = z.object({ email: emailSchema, password: z.string().min(1).max(128), captchaToken: z.string().optional() }).safeParse(req.body);
    if (!body.success) return res.status(401).json({ message: GENERIC_LOGIN_ERROR });
    if (!(await deps.verifyCaptcha(body.data.captchaToken, req.ip))) return res.status(400).json({ message: "CAPTCHA verification failed" });
    const { data, error } = await anon().auth.signInWithPassword({ email: body.data.email, password: body.data.password });
    if (error || !data.session) {
      log("warn", "login failed", { ip: req.ip });
      return res.status(401).json({ message: GENERIC_LOGIN_ERROR });
    }
    const mfaRequired = (data.user.factors ?? []).some((f) => f.status === "verified" && f.factor_type === "totp");
    await sessionResponse(res, data.session, data.user.user_metadata, data.user.app_metadata, { mfaRequired });
  });

  // ---- refresh: the refresh cookie is only sent to /api/auth, so the SPA calls this when any API answers 401 ----
  r.post("/refresh", sessionLim, lenient, (_req, res) => { res.status(204).end(); });

  // ---- logout: revoke the refresh token at Supabase AND clear cookies --------------------------------
  r.post("/logout", async (req, res) => {
    const { access, refresh: rt } = readSessionCookies(req, cfg);
    try {
      let token: string | undefined = access;
      let valid = false;
      if (token) { try { await deps.verify(token); valid = true; } catch { /* expired: try the refresh token */ } }
      if (!valid && rt && /^[A-Za-z0-9_-]{8,200}$/.test(rt)) token = (await refresh(rt))?.accessToken;
      if (token) await admin().auth.admin.signOut(token, "local");
    } catch (e) { log("warn", "logout: could not revoke session", { error: (e as Error).message }); }
    clearSessionCookies(res, cfg);
    res.status(204).end();
  });

  // ---- session info ---------------------------------------------------------------------------------
  r.get("/me", lenient, async (req, res) => {
    const fullName = await deps.tenants.fullName(req.auth!.userId).catch(() => null);
    res.json({ user: { id: req.auth!.userId, email: req.auth!.email, fullName }, aal: req.auth!.aal, memberships: req.memberships, activeAccountId: req.tenant?.accountId ?? null, role: req.tenant?.role ?? null });
  });

  r.post("/workspace", sessionLim, authenticate, async (req, res) => {
    const body = z.object({ accountId: z.string().uuid() }).safeParse(req.body);
    const target = body.success ? req.memberships?.find((m) => m.accountId === body.data.accountId.toLowerCase()) : undefined;
    if (!target) return res.status(404).json({ message: "Not found" });
    await deps.tenants.setLastActive(req.auth!.userId, target.accountId);
    res.json({ activeAccountId: target.accountId, role: target.role });
  });

  // ---- a signed-in person starts another workspace of their own (they become its Admin and owner; the database caps it at 5) ----
  r.post("/workspaces", sessionLim, lenient, async (req, res) => {
    const body = z.object({ name: z.string().transform((s) => s.replace(/\s+/g, " ").trim()).pipe(z.string().min(1).max(100).regex(/^[^\u0000-\u001f\u007f<>\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]+$/)) }).strict().safeParse(req.body);
    if (!body.success) return res.status(400).json({ message: "Enter a name of up to 100 characters, without < or >" });
    // someone who has set up an authenticator app must have confirmed with it in this session
    if (req.auth!.aal !== "aal2") {
      const c = await userClient(req);
      const { data, error } = await c.auth.mfa.listFactors();
      await syncCookies(c, res);
      if (error) return res.status(503).json({ message: "Could not check your sign-in. Try again in a moment" });
      if ((data?.totp ?? []).some((f) => f.status === "verified")) return res.status(403).json({ message: "Confirm with your authenticator app first", code: "mfa_required" });
    }
    let accountId: string;
    try { accountId = await deps.tenants.createAccount(req.auth!.userId, body.data.name); }
    catch (e) {
      const err = e as { code?: string; message?: string; cause?: { code?: string; message?: string } };
      if ((err.code === "42501" || err.cause?.code === "42501") && /limit/i.test(`${err.message ?? ""} ${err.cause?.message ?? ""}`)) return res.status(403).json({ message: "You can own up to 5 workspaces" });
      throw e;
    }
    await deps.tenants.setLastActive(req.auth!.userId, accountId).catch(() => {});
    res.status(201).json({ accountId });
  });

  // ---- invitations ----------------------------------------------------------------------------------
  const tokenSchema = z.string().min(32).max(200);
  r.post("/invite/peek", deps.rateLimit, async (req, res) => {
    const body = z.object({ token: tokenSchema }).safeParse(req.body);
    const row = body.success
      ? (await withPublic((tx) => tx.execute(sql`select email, account_name, role from app.peek_invitation(${body.data.token}::text)`))).rows[0] as any
      : undefined;
    if (!row) return res.status(404).json({ message: "This invitation is not valid" });
    res.json({ email: row.email, accountName: row.account_name, role: row.role });
  });

  r.post("/invite/accept", deps.rateLimit, optionalAuth, async (req, res) => {
    const body = z.object({ token: tokenSchema, password: passwordSchema.optional(), fullName: nameSchema.optional(), captchaToken: z.string().optional() }).safeParse(req.body);
    if (!body.success) return res.status(400).json({ message: nameProblem(body.error) ?? "Please check the details and try again" });
    const invalid = () => res.status(404).json({ message: "This invitation is not valid" });

    if (req.auth) {
      // signed in: accept for the verified identity (the database matches the invited email)
      try {
        const accountId = await deps.tenants.acceptInvitation(req.auth.userId, body.data.token);
        await deps.tenants.setLastActive(req.auth.userId, accountId).catch(() => {});
        return res.json({ accountId });
      } catch (e) { log("info", "invite/accept refused", { error: (e as Error).message }); return invalid(); }
    }

    // new user: the emailed token proves they own the address, so the account is created already confirmed
    if (!body.data.password || !body.data.fullName) return res.status(400).json({ message: "Please check the details and try again" });
    if (!(await deps.verifyCaptcha(body.data.captchaToken, req.ip))) return res.status(400).json({ message: "CAPTCHA verification failed" });
    const row = (await withPublic((tx) => tx.execute(sql`select email from app.peek_invitation(${body.data.token}::text)`))).rows[0] as any;
    if (!row) return invalid();
    let userId: string | undefined;
    const created = await admin().auth.admin.createUser({ email: row.email, password: body.data.password, email_confirm: true, user_metadata: { full_name: body.data.fullName } });
    if (created.data?.user) userId = created.data.user.id;
    else {
      // an UNCONFIRMED squatter on this address is taken over: the token holder owns the mailbox
      const u = (await withPublic((tx) => tx.execute(sql`select app.unconfirmed_user(${row.email}::text) as id`))).rows[0] as any;
      if (u?.id) {
        const upd = await admin().auth.admin.updateUserById(u.id, { password: body.data.password, email_confirm: true, user_metadata: { full_name: body.data.fullName } });
        if (!upd.error) userId = u.id;
      }
    }
    if (!userId) return res.status(409).json({ message: "An account already exists for this email: sign in, then open the invitation link again" });
    const { data, error } = await anon().auth.signInWithPassword({ email: row.email, password: body.data.password });
    if (error || !data.session) return res.status(500).json({ message: "Account created: please sign in" });
    try {
      await deps.tenants.ensureProfile(userId, body.data.fullName);
      const accountId = await deps.tenants.acceptInvitation(userId, body.data.token);
      await deps.tenants.setLastActive(userId, accountId).catch(() => {});
      await sessionResponse(res, data.session, data.user.user_metadata, data.user.app_metadata, { accountId });
    } catch (e) { log("info", "invite/accept refused", { error: (e as Error).message }); invalid(); }
  });

  // ---- MFA (TOTP) -----------------------------------------------------------------------------------
  r.post("/mfa/enroll", sessionLim, lenient, async (req, res) => {
    const c = await userClient(req);
    const { data: factors } = await c.auth.mfa.listFactors();
    const verified = (factors?.totp ?? []).some((f) => f.status === "verified");
    // a password-only session must not add a second factor to an account that already has one (that would bypass MFA)
    if (verified && req.auth!.aal !== "aal2") return res.status(403).json({ message: "Multi-factor authentication required", code: "mfa_required" });
    for (const f of (factors?.all ?? []).filter((x) => x.status !== "verified")) await c.auth.mfa.unenroll({ factorId: f.id }); // stale half-finished enrolments
    const { data, error } = await c.auth.mfa.enroll({ factorType: "totp", friendlyName: `hireos-${Date.now()}` });
    await syncCookies(c, res);
    if (error || !data) return res.status(400).json({ message: "Could not start enrolment" });
    res.json({ factorId: data.id, uri: data.totp.uri, secret: data.totp.secret });
  });

  r.post("/mfa/verify", lenient, perUser, async (req, res) => {
    const body = z.object({ factorId: z.string().uuid(), code: z.string().regex(/^\d{6}$/) }).safeParse(req.body);
    if (!body.success) return res.status(400).json({ message: "Invalid code" });
    const c = await userClient(req);
    const { data, error } = await c.auth.mfa.challengeAndVerify({ factorId: body.data.factorId, code: body.data.code });
    if (error || !data) return res.status(401).json({ message: "Invalid code" });
    const session = await syncCookies(c, res);
    if (!session) return res.status(401).json({ message: "Invalid code" });
    const claims = await deps.verify(session.access_token);
    res.json({ aal: claims.aal });
  });

  r.get("/mfa/factors", lenient, async (req, res) => {
    const c = await userClient(req);
    const { data } = await c.auth.mfa.listFactors();
    await syncCookies(c, res);
    res.json({ factors: (data?.totp ?? []).map((f) => ({ id: f.id, status: f.status })) });
  });

  // ---- change password (signed in) -------------------------------------------------------------------
  // The current password is checked first, so a stolen browser session alone cannot lock the owner out. Every other
  // signed-in device is signed out afterwards; this one stays signed in.
  // Wrong current-password guesses are also counted per person (a thief with a stolen session can switch IP addresses).
  const pwFails = new Map<string, { n: number; until: number }>();
  r.post("/password", authenticate, perUser, async (req, res) => {
    const f = pwFails.get(req.auth!.userId);
    if (f && f.until > Date.now() && f.n >= 5) return res.status(429).json({ message: "Too many wrong passwords. Try again in a few minutes" });
    const body = z.object({ currentPassword: z.string().min(1).max(128), newPassword: passwordSchema }).safeParse(req.body);
    if (!body.success) return res.status(400).json({ message: "The new password must be at least 12 characters and include an uppercase letter, a lowercase letter, a number and a symbol" });
    if (body.data.newPassword === body.data.currentPassword) return res.status(400).json({ message: "Choose a password you have not used here before" });
    const email = req.auth!.email;
    if (!email) return res.status(400).json({ message: "This account has no email address to verify against" });
    const check = await anon().auth.signInWithPassword({ email, password: body.data.currentPassword });
    if (check.error || !check.data.session) {
      const cur = pwFails.get(req.auth!.userId);
      pwFails.set(req.auth!.userId, { n: cur && cur.until > Date.now() ? cur.n + 1 : 1, until: Date.now() + 15 * 60_000 });
      if (pwFails.size > 5000) pwFails.forEach((v, k) => { if (v.until < Date.now()) pwFails.delete(k); });
      log("warn", "password change: current password rejected", { ip: req.ip, userId: req.auth!.userId });
      return res.status(403).json({ message: "Your current password is not correct", code: "wrong_password" });
    }
    pwFails.delete(req.auth!.userId);
    // the check opened a throwaway session of its own: close it so it does not linger
    await admin().auth.admin.signOut(check.data.session.access_token, "local").catch(() => {});
    const c = await userClient(req);
    const upd = await c.auth.updateUser({ password: body.data.newPassword });
    if (upd.error) {
      log("warn", "password change failed", { status: upd.error.status });
      const code = (upd.error as { code?: string }).code ?? "";
      if (code === "same_password") return res.status(400).json({ message: "Choose a password you have not used here before" });
      if (/aal2|reauth/i.test(code)) return res.status(403).json({ message: "Confirm with your authenticator app first, then try again", code: "mfa_required" });
      const weak = upd.error.status === 422 || code === "weak_password";
      return res.status(weak ? 400 : 502).json({ message: weak ? "That password was not accepted. Try a longer or less common one" : "The password could not be changed. Try again in a moment" });
    }
    const others = await c.auth.signOut({ scope: "others" });
    if (others.error) log("warn", "password change: other sessions were not signed out", { status: others.error.status });
    await syncCookies(c, res);
    try { await withTenant({ userId: req.auth!.userId, accountId: req.tenant!.accountId }, (tx) => tx.execute(sql`select app.write_audit('auth.password_change', 'profile', ${req.auth!.userId}::uuid, '{}'::jsonb)`)); }
    catch (e) { log("warn", "password change: audit entry not written", { error: (e as Error).message }); }
    res.json({ ok: true, otherSessionsEnded: !others.error });
  });

  // JSON errors only: never an HTML page or stack trace
  r.use((err: unknown, _req: Request, res: Response, next: (e?: unknown) => void) => {
    if (res.headersSent) return next(err);
    if (err instanceof InvalidTokenError) { clearSessionCookies(res, cfg); return res.status(401).json({ message: "Unauthorized" }); }
    const infra = err instanceof Error && (err.name === "JWKSTimeout" || (err as any).status === 0 || ((err as any).status >= 500));
    log("error", "auth route error", { error: err instanceof Error ? err.message : String(err) });
    res.status(infra ? 503 : 500).json({ message: infra ? "Service temporarily unavailable" : "Something went wrong" });
  });

  return { router: r, authenticate };
}
