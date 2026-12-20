// The NEW application server (Phase 5): sign-in through Supabase Auth, the tenant-safe API under /api, and the client.
// Run with `npm run dev:v2` (local Supabase) or build it for the cutover. The legacy server/index.ts is untouched until Phase 6.
import "dotenv/config";
import express, { type NextFunction, type Request, type Response } from "express";
import helmet from "helmet";
import nodemailer from "nodemailer";
import { createHmac } from "node:crypto";
import { createServer } from "node:http";
import { mountAuthV2 } from "./auth2";
import { mountV2 } from "./v2";
import { rawBodySaver } from "./v2/webhook-signature";
import { parseKeyring } from "./secrets/keyring";
import { realProviders } from "./v2/calendar-providers";
import { realExternalApis } from "./integrations/external-apis";
import { realSlackSender } from "./integrations/slack";
import { extractPdfText, realAiClient } from "./ai/resume-ai";
import { supabaseContractStore, supabaseResumeStore } from "./v2/resume-store";
import { apiRateLimiter, authRateLimiter, publicRateLimiter, sessionRateLimiter, workRateLimiter, mfaRateLimiter } from "./security/rate-limit";
import { getTurnstileSiteKey, verifyTurnstileToken } from "./security/turnstile";
import { serveStatic, log } from "./utils";

const need = (k: string) => { const v = process.env[k]; if (!v) throw new Error(`${k} is not set`); return v; };
const dev = process.env.NODE_ENV === "development";

/** Invitation emails. Supabase sends its own sign-up/reset emails; ours are only invitations. With no SMTP settings the text is printed (development only). */
function makeMailer() {
  if (process.env.SMTP_HOST) {
    // short timeouts, so a wrong host or a blocked port shows up as an error within seconds instead of hanging the request
    const t = nodemailer.createTransport({ connectionTimeout: 10_000, greetingTimeout: 10_000, socketTimeout: 20_000, host: process.env.SMTP_HOST, port: Number(process.env.SMTP_PORT || 587), secure: process.env.SMTP_SECURE === "true", auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS } : undefined });
    return { send: async (m: { to: string; subject: string; text: string; html?: string }) => { await t.sendMail({ from: process.env.SMTP_FROM || process.env.SMTP_USER, ...m }); } };
  }
  if (!dev) throw new Error("SMTP_HOST is not set: invitations could not be emailed");
  return { send: async (m: { to: string; subject: string; text: string; html?: string }) => { log(`[dev mail] to ${m.to}: ${m.subject}\n${m.text}`, "mail"); } };
}

export async function buildApp() {
  // never run with a half-configured environment: an unset or misspelled NODE_ENV must not weaken the CAPTCHA or the cookies
  if (!["development", "test", "production"].includes(process.env.NODE_ENV ?? "")) throw new Error("NODE_ENV must be development, test or production");
  if (process.env.NODE_ENV === "production" && !process.env.TURNSTILE_SECRET_KEY) throw new Error("TURNSTILE_SECRET_KEY is not set");
  const app = express();
  app.set("trust proxy", 1);
  app.use(helmet({
    contentSecurityPolicy: dev ? false : { directives: { defaultSrc: ["'self'"], styleSrc: ["'self'", "'unsafe-inline'"], scriptSrc: ["'self'", "https://challenges.cloudflare.com"], frameSrc: ["https://challenges.cloudflare.com"], fontSrc: ["'self'", "data:"], objectSrc: ["'none'"], baseUri: ["'self'"], formAction: ["'self'"], imgSrc: ["'self'", "data:"], connectSrc: ["'self'", "https://challenges.cloudflare.com"] } },
    hsts: { maxAge: 31536000, includeSubDomains: true, preload: true },
  }));
  app.use("/api", apiRateLimiter);
  app.use(express.json({ limit: "1mb", verify: rawBodySaver }));

  const verifyCaptcha = async (token: string | undefined, ip: string | undefined) => !!token && (await verifyTurnstileToken(token, ip));
  app.get("/api/auth/captcha-config", (_req, res) => res.json({ siteKey: getTurnstileSiteKey(), enabled: true }));
  const mailer = makeMailer();
  const { authenticate } = mountAuthV2(app, { mailer, verifyCaptcha, rateLimit: authRateLimiter, sessionLimit: sessionRateLimiter, userLimit: mfaRateLimiter });
  app.get("/api/public/config", (_req, res) => res.json({ turnstileSiteKey: getTurnstileSiteKey() }));

  const signingKey = need("CONTEXT_SIGNING_KEY");
  mountV2(app, {
    mailer,
    keyring: parseKeyring(need("ENCRYPTION_KEYS")),
    calendarProviders: realProviders(),
    oauthStateKey: createHmac("sha256", signingKey).update("oauth-state").digest(),
    secureCookies: !dev,
    authenticate, rateLimit: workRateLimiter, publicRateLimit: publicRateLimiter, verifyCaptcha,
    connectors: { apis: realExternalApis(), slack: realSlackSender, ai: realAiClient, extractText: extractPdfText },
    resumeStore: supabaseResumeStore(), contractStore: supabaseContractStore(),
    appUrl: need("APP_URL"),
  });

  app.use("/api", (_req, res) => { res.status(404).json({ message: "Not found" }); });
  app.use((err: any, _req: Request, res: Response, _next: NextFunction) => {
    console.error("unhandled:", err?.message?.slice?.(0, 200));
    res.status(500).json({ message: "Something went wrong" });
  });
  return app;
}

async function main() {
  const app = await buildApp();
  const server = createServer(app);
  if (dev) { const vite = await import("./vite"); await vite.setupVite(app, server); } else serveStatic(app);
  const port = Number(process.env.PORT || 5000);
  server.listen(port, "0.0.0.0", () => log(`new HireOS app on port ${port}`));
}
if (process.argv[1] && /v2-app\.[tj]s$/.test(process.argv[1])) main().catch((e) => { console.error("failed to start:", e.message); process.exit(1); });
