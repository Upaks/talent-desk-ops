import type { NextFunction, Request, Response } from "express";

export const CSRF_HEADER = "x-hireos-csrf";
const SAFE = new Set(["GET", "HEAD", "OPTIONS"]);

/**
 * CSRF defence for cookie-authenticated APIs, with no server state:
 *  1. state changes only through POST/PUT/PATCH/DELETE (GET/HEAD/OPTIONS never change state);
 *  2. a custom header, which a cross-site form or <img> cannot send and a cross-origin fetch cannot send without a CORS preflight we never approve;
 *  3. the Origin (or, failing that, Referer) must be on the allowlist.
 * SameSite=Strict cookies are the first layer; this is the second.
 */
export function csrfGuard(allowedOrigins: string[], opts: { skip?: (req: Request) => boolean } = {}) {
  const allowed = new Set(allowedOrigins);
  return (req: Request, res: Response, next: NextFunction) => {
    if (SAFE.has(req.method) || opts.skip?.(req)) return next();
    if (req.headers[CSRF_HEADER] !== "1") return res.status(403).json({ message: "Forbidden" });
    let origin = req.headers.origin as string | undefined;
    if (!origin || origin === "null") {
      const ref = req.headers.referer;
      if (ref) { try { origin = new URL(ref).origin; } catch { origin = undefined; } }
    }
    if (!origin || !allowed.has(origin)) return res.status(403).json({ message: "Forbidden" });
    next();
  };
}
