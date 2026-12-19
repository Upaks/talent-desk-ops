/**
 * Fail fast in production when security-critical configuration is missing.
 * A server that boots with test CAPTCHA keys or without encryption is worse than one that refuses to boot.
 */

const TURNSTILE_TEST_SECRET = "1x0000000000000000000000000000000AA";

export function assertProductionSecurityConfig(): void {
  if (process.env.NODE_ENV !== "production") return;

  const problems: string[] = [];

  const session = process.env.SESSION_SECRET;
  if (!session || session.length < 32) {
    problems.push("SESSION_SECRET must be set to at least 32 random characters");
  }

  const enc = process.env.ENCRYPTION_KEY;
  if (!enc || !/^[0-9a-fA-F]{64}$/.test(enc)) {
    problems.push("ENCRYPTION_KEY must be set to 64 hex characters (32 bytes)");
  }

  const turnstile = process.env.TURNSTILE_SECRET_KEY;
  if (!turnstile || turnstile === TURNSTILE_TEST_SECRET) {
    problems.push("TURNSTILE_SECRET_KEY must be set to your real Cloudflare Turnstile secret (the test key always passes)");
  }

  if (!process.env.DATABASE_URL) {
    problems.push("DATABASE_URL must be set");
  }

  if (problems.length > 0) {
    throw new Error(
      "Refusing to start: insecure production configuration.\n - " + problems.join("\n - ")
    );
  }
}
