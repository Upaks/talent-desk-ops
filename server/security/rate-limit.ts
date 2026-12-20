/**
 * Rate limiting middleware for API endpoints
 * Prevents brute force attacks and DoS
 */

import rateLimit, { ipKeyGenerator } from 'express-rate-limit';
import type { Request } from 'express';

/**
 * The new app signs people in with httpOnly cookies (see server/auth2/cookies.ts), not the old
 * session login, so "signed in" here means "sent our access cookie". This is only used to pick a
 * limit; the real check happens in the auth middleware, so a fake cookie gains nothing but a
 * higher request rate.
 */
function looksSignedIn(req: Request): boolean {
  const c = req.headers.cookie;
  return !!c && /(?:^|;\s*)(?:__Host-)?hireos_at=/.test(c);
}

/**
 * General API rate limiter
 * - Authenticated users: 1000 requests per minute
 * - Everyone else (public pages such as apply and booking): 240 requests per minute
 */
export const apiRateLimiter = rateLimit({
  windowMs: 1 * 60 * 1000, // 1 minute
  max: (req: Request) => {
    if (looksSignedIn(req)) {
      return 1000;
    }
    return 240;
  },
  message: {
    error: 'Too many requests, please try again later',
    retryAfter: '1 minute'
  },
  standardHeaders: true,
  legacyHeaders: false,
  // Disable all validations to avoid IPv6 warnings
  validate: false,
});

/**
 * Public pages a person opens from an emailed link (booking, offer, apply). Each page load makes several requests,
 * so this is a per-minute limit and has its own counter: it must not share the strict sign-in counter below.
 */
export const publicRateLimiter = rateLimit({
  windowMs: 1 * 60 * 1000,
  max: 60,
  message: { error: "Too many requests, please try again later", retryAfter: "1 minute" },
  standardHeaders: true,
  legacyHeaders: false,
  validate: false,
});

/**
 * Rate limiter for the credential endpoints only (sign in, register, forgot/reset password, invitations)
 * 10 attempts per 15 minutes per IP
 */
export const authRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 10,
  message: {
    error: 'Too many login attempts, please try again later',
    retryAfter: '15 minutes'
  },
  standardHeaders: true,
  legacyHeaders: false,
  validate: false,
});

/** Counts per signed-in person when we know who it is, otherwise per IP (an office shares one IP). */
function perUserKey(req: Request): string {
  const id = (req as Request & { auth?: { userId?: string } }).auth?.userId;
  return id ? `u:${id}` : `ip:${ipKeyGenerator(req.ip ?? "unknown")}`;
}

/**
 * Session upkeep (token refresh, switching or creating a workspace, starting MFA setup).
 * The app calls these on its own, so they get a roomy per-minute limit and their own counter.
 */
export const sessionRateLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 120,
  message: { error: "Too many requests, please try again later", retryAfter: "1 minute" },
  standardHeaders: true,
  legacyHeaders: false,
  validate: false,
});

/**
 * Everything a signed-in person does that changes data (team, integrations, AI, imports, connectors).
 * Counted per user, so one busy colleague cannot lock out the office, and separate from the sign-in counter.
 */
export const workRateLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 120,
  keyGenerator: perUserKey,
  message: { error: "Too many requests, please try again later", retryAfter: "1 minute" },
  standardHeaders: true,
  legacyHeaders: false,
  validate: false,
});

/** Authenticator-code guesses and password changes: strict, but per user (these routes run after the sign-in check). */
export const mfaRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 15,
  keyGenerator: perUserKey,
  message: { error: "Too many attempts, please try again later", retryAfter: "15 minutes" },
  standardHeaders: true,
  legacyHeaders: false,
  validate: false,
});

/**
 * Rate limiter for sensitive endpoints (user management, settings)
 */
export const sensitiveRateLimiter = rateLimit({
  windowMs: 1 * 60 * 1000, // 1 minute
  max: (req: Request) => {
    if (looksSignedIn(req)) {
      return 100;
    }
    return 10;
  },
  message: {
    error: 'Too many requests to this endpoint, please try again later',
    retryAfter: '1 minute'
  },
  standardHeaders: true,
  legacyHeaders: false,
  validate: false,
});

/**
 * File upload rate limiter
 * 20 uploads per hour for authenticated, 5 for anonymous
 */
export const uploadRateLimiter = rateLimit({
  windowMs: 60 * 60 * 1000, // 1 hour
  max: (req: Request) => {
    if (looksSignedIn(req)) {
      return 20;
    }
    return 5;
  },
  message: {
    error: 'Too many file uploads, please try again later',
    retryAfter: '1 hour'
  },
  standardHeaders: true,
  legacyHeaders: false,
  validate: false,
});
