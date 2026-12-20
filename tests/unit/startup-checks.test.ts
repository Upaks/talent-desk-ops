import { describe, it, expect, afterEach } from "vitest";
import { assertProductionSecurityConfig } from "../../server/security/startup-checks";

const saved = { ...process.env };
afterEach(() => { process.env = { ...saved }; });

describe("assertProductionSecurityConfig", () => {
  it("does not throw in development", () => {
    process.env.NODE_ENV = "development";
    expect(() => assertProductionSecurityConfig()).not.toThrow();
  });
  it("throws in production when secrets are missing", () => {
    process.env.NODE_ENV = "production";
    delete process.env.SESSION_SECRET; delete process.env.ENCRYPTION_KEY;
    delete process.env.TURNSTILE_SECRET_KEY; delete process.env.DATABASE_URL;
    expect(() => assertProductionSecurityConfig()).toThrow();
  });
  it("rejects the Turnstile test secret in production", () => {
    process.env.NODE_ENV = "production";
    process.env.SESSION_SECRET = "x".repeat(40);
    process.env.ENCRYPTION_KEY = "a".repeat(64);
    process.env.TURNSTILE_SECRET_KEY = "1x0000000000000000000000000000000AA";
    process.env.DATABASE_URL = "postgres://u:p@h/db";
    expect(() => assertProductionSecurityConfig()).toThrow();
  });
  it("passes with a complete config", () => {
    process.env.NODE_ENV = "production";
    process.env.SESSION_SECRET = "x".repeat(40);
    process.env.ENCRYPTION_KEY = "a".repeat(64);
    process.env.TURNSTILE_SECRET_KEY = "real-secret-value";
    process.env.DATABASE_URL = "postgres://u:p@h/db";
    expect(() => assertProductionSecurityConfig()).not.toThrow();
  });
});
