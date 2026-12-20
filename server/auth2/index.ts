import type { Express, RequestHandler } from "express";
import { loadAuthConfig, type AuthConfig } from "./config";
import { createJwtVerifier } from "./jwt";
import { csrfGuard } from "./csrf";
import { createAuthRouter, type Mailer } from "./routes";
import { dbTenantApi } from "./tenant-api";

export { requireTenant, requireRole, requireMfaForPrivileged, requireRecentAuth } from "./authenticate";

export interface MountOptions {
  cfg?: AuthConfig;
  mailer: Mailer;
  verifyCaptcha: (token: string | undefined, ip: string | undefined) => Promise<boolean>;
  rateLimit: RequestHandler;
  sessionLimit?: RequestHandler;
  userLimit?: RequestHandler;
}

/**
 * Mounts /api/auth/* and the CSRF guard for every /api route. Returns `authenticate`, the middleware
 * protecting all other routes (then add requireTenant / requireMfaForPrivileged / requireRole(n)).
 * NOT wired into server/index.ts yet: the running app still uses the legacy session login until cutover.
 */
export function mountAuthV2(app: Express, opts: MountOptions) {
  const cfg = opts.cfg ?? loadAuthConfig();
  const verify = createJwtVerifier({ issuer: `${cfg.supabaseUrl}/auth/v1` });
  app.use("/api", csrfGuard(cfg.allowedOrigins, {
    // public, cookie-less flows that cannot carry our header (offer link, public apply) are protected by their own tokens
    skip: (req) => req.method === "POST" && /^\/api\/(upload\/resume|applications\/public|public\/jobs\/[^/]+\/(apply|resume)|webhooks\/calendar\/[^/]+|public\/booking\/[^/]+\/book|public\/offers\/[^/]+\/respond)$/.test(req.originalUrl.split("?")[0]),
  }));
  const { router, authenticate } = createAuthRouter({ cfg, verify, tenants: dbTenantApi, mailer: opts.mailer, verifyCaptcha: opts.verifyCaptcha, rateLimit: opts.rateLimit, sessionLimit: opts.sessionLimit, userLimit: opts.userLimit });
  app.use("/api/auth", router);
  return { authenticate, cfg };
}
