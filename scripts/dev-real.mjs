// Starts the NEW app on your computer, connected to your REAL Supabase project (the settings come from your .env).
// Usage: npm run dev:real      Then open http://localhost:5000
// It uses Cloudflare's public test CAPTCHA keys so the security check always passes on localhost; your real keys stay untouched.
import { spawn } from "node:child_process";
import { config } from "dotenv";
config();
const need = ["APP_DATABASE_URL", "PUBLIC_DATABASE_URL", "WORKER_DATABASE_URL", "CONTEXT_SIGNING_KEY", "ENCRYPTION_KEYS", "SUPABASE_URL", "SUPABASE_ANON_KEY", "SUPABASE_SERVICE_ROLE_KEY"];
const missing = need.filter((k) => !process.env[k]);
if (missing.length) { console.error("These settings are missing in your .env: " + missing.join(", ")); process.exit(1); }
const port = process.env.PORT || "5000";
// Use the https address from .env (for example an ngrok tunnel) when there is one; otherwise plain localhost.
const fromEnv = (process.env.APP_URL || "").replace(/\/+$/, "");
const appUrl = /^https:\/\/[^/\s]+$/i.test(fromEnv) ? fromEnv : `http://localhost:${port}`;
const env = {
  ...process.env, NODE_ENV: "development", PORT: port, APP_URL: appUrl,
  TURNSTILE_SITE_KEY: "1x00000000000000000000AA", TURNSTILE_SECRET_KEY: "1x0000000000000000000000000000000AA",
};
console.log(`Sign-in and emailed links use ${appUrl}. Open the app at that address.`);
console.log(`Starting the new HireOS app on http://localhost:${port} against your REAL Supabase project. Invitation emails are printed here.`);
spawn("npx", ["tsx", "server/v2-app.ts"], { stdio: "inherit", shell: true, env }).on("exit", (c) => process.exit(c ?? 0));
