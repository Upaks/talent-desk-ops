import type { NextFunction, Request, RequestHandler, Response } from "express";
import type { AuthConfig } from "./config";
import { InvalidTokenError, type JwtVerifier } from "./jwt";
import { readSessionCookies, setSessionCookies, clearSessionCookies, type SessionTokens } from "./cookies";
import type { TenantApi } from "./tenant-api";
import { MFA_MAX_RANK, rankOf } from "./types";

export const WORKSPACE_HEADER = "x-hireos-workspace";
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface AuthenticateDeps {
  cfg: Pick<AuthConfig, "secureCookies">;
  verify: JwtVerifier;
  /** Exchange a refresh token for new tokens, or null when it is invalid/revoked. */
  refresh: (refreshToken: string) => Promise<SessionTokens | null>;
  tenants: TenantApi;
}

/** One refresh per refresh token at a time (parallel requests would otherwise trip refresh-token reuse detection). */
const inflight = new Map<string, Promise<SessionTokens | null>>();

export interface AuthenticateOptions {
  /** Block owners/admin/ceo/coo/director who have not completed TOTP in this session (default true). */
  enforceMfa?: boolean;
  /** On failure continue without req.auth instead of answering 401 (used where an anonymous path also exists). */
  optional?: boolean;
  /** Ignore x-hireos-workspace (session bootstrap routes: a stale hint must not lock the SPA out). */
  ignoreWorkspaceHint?: boolean;
}

const REFRESH_TOKEN_RE = /^[A-Za-z0-9_-]{8,200}$/;
const MAX_INFLIGHT = 2000;

export function createAuthenticate(deps: AuthenticateDeps, opts: AuthenticateOptions = {}): RequestHandler {
  const enforceMfa = opts.enforceMfa ?? true;
  async function singleFlightRefresh(rt: string) {
    let p = inflight.get(rt);
    if (!p) {
      if (inflight.size >= MAX_INFLIGHT) return null; // shed load instead of growing without bound
      p = deps.refresh(rt).finally(() => setTimeout(() => inflight.delete(rt), 15_000).unref());
      inflight.set(rt, p);
    }
    return p;
  }

  return async function authenticate(req: Request, res: Response, next: NextFunction) {
    try {
      const { access, refresh } = readSessionCookies(req, deps.cfg);
      let token = access;
      let claims = null as Awaited<ReturnType<JwtVerifier>> | null;
      if (token) {
        try { claims = await deps.verify(token); } catch (e) { if (!(e instanceof InvalidTokenError)) throw e; }
      }
      if (!claims && refresh && REFRESH_TOKEN_RE.test(refresh)) {
        const fresh = await singleFlightRefresh(refresh);
        if (fresh) {
          try {
            claims = await deps.verify(fresh.accessToken);
            token = fresh.accessToken;
            req.sessionTokens = { access: token, refresh: fresh.refreshToken };
            setSessionCookies(res, fresh, deps.cfg); // only after the new token verified
          } catch (e) { if (!(e instanceof InvalidTokenError)) throw e; claims = null; }
        }
      }
      if (!claims || !token) {
        if (opts.optional) return next();
        if (refresh || access) clearSessionCookies(res, deps.cfg);
        return res.status(401).json({ message: "Unauthorized" });
      }
      req.auth = claims;
      req.sessionTokens ??= { access: token, refresh };

      // Workspace: the header is only a hint. Role comes from the database membership on every request.
      const memberships = await deps.tenants.listMemberships(claims.userId);
      req.memberships = memberships;
      const hint = opts.ignoreWorkspaceHint ? undefined : req.headers[WORKSPACE_HEADER];
      let chosen = undefined as (typeof memberships)[number] | undefined;
      if (typeof hint === "string" && hint) {
        chosen = UUID_RE.test(hint) ? memberships.find((m) => m.accountId === hint.toLowerCase()) : undefined;
        if (!chosen) return res.status(404).json({ message: "Not found" }); // 404, never 403: do not confirm a workspace exists
      } else if (memberships.length) {
        const last = await deps.tenants.lastActiveAccount(claims.userId);
        chosen = memberships.find((m) => m.accountId === last) ?? memberships[0];
      }
      if (chosen) req.tenant = { accountId: chosen.accountId, accountName: chosen.accountName, role: chosen.role };
      if (enforceMfa && req.tenant && rankOf(req.tenant.role) <= MFA_MAX_RANK && claims.aal !== "aal2") {
        return res.status(403).json({ message: "Multi-factor authentication required", code: "mfa_required" });
      }
      next();
    } catch (e) {
      next(e);
    }
  };
}

/** Blocks everything except onboarding routes until the user belongs to a workspace. */
export const requireTenant: RequestHandler = (req, res, next) => {
  if (!req.auth) return res.status(401).json({ message: "Unauthorized" });
  if (!req.tenant) return res.status(404).json({ message: "Not found" });
  next();
};

/** maxRank: 1 admin, 2 ceo, 3 coo, 4 director, 5 projectManager, 6 hiringManager (lower = more power). */
export function requireRole(maxRank: number): RequestHandler {
  return (req, res, next) => {
    if (!req.auth) return res.status(401).json({ message: "Unauthorized" });
    if (!req.tenant || rankOf(req.tenant.role) > maxRank) return res.status(403).json({ message: "Forbidden" });
    next();
  };
}

/** Owners/admin/ceo/coo/director must have completed TOTP in this session (aal2) before touching anything but onboarding. */
export const requireMfaForPrivileged: RequestHandler = (req, res, next) => {
  if (req.tenant && rankOf(req.tenant.role) <= MFA_MAX_RANK && req.auth?.aal !== "aal2") {
    return res.status(403).json({ message: "Multi-factor authentication required", code: "mfa_required" });
  }
  next();
};

/** Sensitive actions (ownership transfer, key rotation, export, erasure): password/TOTP entered within `seconds`. */
export function requireRecentAuth(seconds: number, now: () => number = () => Date.now() / 1000): RequestHandler {
  return (req, res, next) => {
    const latest = req.auth?.authTimes.length ? Math.max(...req.auth.authTimes) : 0;
    if (!latest || now() - latest > seconds) return res.status(403).json({ message: "Please confirm your identity again", code: "reauth_required" });
    next();
  };
}
