import type { Request, Response } from "express";
import type { AuthConfig } from "./config";

/**
 * Two httpOnly cookies, never readable by scripts and never in a JSON body or localStorage.
 *  - access: short lived JWT, Path=/.  Production name uses the __Host- prefix (Secure, Path=/, no Domain).
 *  - refresh: Path=/api/auth only, so it is sent to the auth endpoints and nowhere else (__Secure- prefix).
 */
export function cookieNames(cfg: Pick<AuthConfig, "secureCookies">) {
  return cfg.secureCookies
    ? { access: "__Host-hireos_at", refresh: "__Secure-hireos_rt" }
    : { access: "hireos_at", refresh: "hireos_rt" };
}

export const REFRESH_PATH = "/api/auth";
const REFRESH_MAX_AGE_S = 7 * 24 * 3600; // time-boxed: a week, regardless of Supabase's own limit

export function parseCookies(header: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  const seen = new Set<string>();
  if (!header) return out;
  for (const part of header.split(";")) {
    const i = part.indexOf("=");
    if (i < 0) continue;
    const k = part.slice(0, i).trim();
    const v = part.slice(i + 1).trim();
    if (k && !seen.has(k)) {
      seen.add(k); // first occurrence wins even if it is malformed
      try { out[k] = decodeURIComponent(v); } catch { /* ignore malformed */ }
    }
  }
  return out;
}

export function readSessionCookies(req: Request, cfg: Pick<AuthConfig, "secureCookies">) {
  const names = cookieNames(cfg);
  const c = parseCookies(req.headers.cookie);
  return { access: c[names.access], refresh: c[names.refresh] };
}

export interface SessionTokens { accessToken: string; refreshToken: string; expiresIn: number }

export function setSessionCookies(res: Response, s: SessionTokens, cfg: Pick<AuthConfig, "secureCookies">) {
  const names = cookieNames(cfg);
  const base = { httpOnly: true, secure: cfg.secureCookies, sameSite: "strict" as const };
  res.cookie(names.access, s.accessToken, { ...base, path: "/", maxAge: Math.max(60, s.expiresIn) * 1000 });
  res.cookie(names.refresh, s.refreshToken, { ...base, path: REFRESH_PATH, maxAge: REFRESH_MAX_AGE_S * 1000 });
}

export function clearSessionCookies(res: Response, cfg: Pick<AuthConfig, "secureCookies">) {
  const names = cookieNames(cfg);
  const base = { httpOnly: true, secure: cfg.secureCookies, sameSite: "strict" as const };
  res.clearCookie(names.access, { ...base, path: "/" });
  res.clearCookie(names.refresh, { ...base, path: REFRESH_PATH });
}
