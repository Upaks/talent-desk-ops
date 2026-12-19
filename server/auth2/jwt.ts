import { createRemoteJWKSet, errors as joseErrors, jwtVerify, type JWTVerifyGetKey } from "jose";

export interface AuthClaims {
  userId: string;
  email: string;
  /** "aal1" = password only, "aal2" = password + TOTP in this session */
  aal: "aal1" | "aal2";
  /** Unix seconds of each authentication method used in this session (from the amr claim). */
  authTimes: number[];
  iat: number;
  exp: number;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export class InvalidTokenError extends Error {}

export interface VerifierOptions {
  /** e.g. https://<ref>.supabase.co/auth/v1 */
  issuer: string;
  /** Override for tests; defaults to the issuer's JWKS endpoint. */
  keys?: JWTVerifyGetKey;
  clockToleranceSeconds?: number;
}

/**
 * Verifies a Supabase access token. Asymmetric algorithms only: HS256 (the shared legacy secret),
 * `none`, and anything else are refused, so a leaked anon/service key or JWT secret cannot mint a session.
 * The public anon and service keys are themselves valid JWTs; the role/sub checks reject them.
 */
export function createJwtVerifier(opts: VerifierOptions) {
  const keys = opts.keys ?? createRemoteJWKSet(new URL(`${opts.issuer}/.well-known/jwks.json`), { cooldownDuration: 30_000, cacheMaxAge: 10 * 60_000 });
  return async function verify(token: string): Promise<AuthClaims> {
    let payload;
    try {
      ({ payload } = await jwtVerify(token, keys, {
        issuer: opts.issuer,
        audience: "authenticated",
        algorithms: ["ES256", "RS256", "EdDSA"],
        clockTolerance: opts.clockToleranceSeconds ?? 5,
        requiredClaims: ["sub", "exp", "iat"],
      }));
    } catch (e) {
      // only genuine token problems mean "invalid"; a JWKS timeout or network error is OUR outage and must not log everyone out
      if (e instanceof joseErrors.JOSEError && !(e instanceof joseErrors.JWKSTimeout)) throw new InvalidTokenError("invalid token");
      throw e;
    }
    const sub = payload.sub;
    if (!sub || !UUID_RE.test(sub)) throw new InvalidTokenError("invalid token");
    if (payload.role !== "authenticated") throw new InvalidTokenError("invalid token");
    if (payload.is_anonymous === true) throw new InvalidTokenError("invalid token");
    const email = typeof payload.email === "string" ? payload.email : "";
    if (!email) throw new InvalidTokenError("invalid token");
    const aal = payload.aal === "aal2" ? "aal2" : "aal1";
    const amr = Array.isArray(payload.amr) ? (payload.amr as Array<{ timestamp?: number }>) : [];
    return {
      userId: sub.toLowerCase(),
      email,
      aal,
      authTimes: amr.map((a) => a?.timestamp).filter((n): n is number => typeof n === "number"),
      iat: payload.iat as number,
      exp: payload.exp as number,
    };
  };
}
export type JwtVerifier = ReturnType<typeof createJwtVerifier>;
