export interface AuthConfig {
  supabaseUrl: string;
  anonKey: string;
  serviceKey: string;
  /** Origins allowed to make state-changing requests, e.g. https://app.example.com */
  allowedOrigins: string[];
  /** Public base URL used in emailed links. */
  appUrl: string;
  /** true in production: __Host-/__Secure- cookie prefixes and Secure flag */
  secureCookies: boolean;
  accessTtlSeconds: number;
}

export function loadAuthConfig(env: NodeJS.ProcessEnv = process.env): AuthConfig {
  const need = (k: string) => {
    const v = env[k];
    if (!v) throw new Error(`${k} is not set`);
    return v;
  };
  const supabaseUrl = need("SUPABASE_URL").replace(/\/+$/, "");
  const appUrl = need("APP_URL").replace(/\/+$/, "");
  const allowedOrigins = (env.ALLOWED_ORIGINS ?? appUrl).split(",").map((s) => s.trim()).filter(Boolean).map((o) => new URL(o).origin);
  // Secure unless NODE_ENV is EXPLICITLY development or test: an unset NODE_ENV must never downgrade cookies or accept http.
  const insecureAllowed = env.NODE_ENV === "development" || env.NODE_ENV === "test";
  const secure = !insecureAllowed;
  if (secure) {
    const bad = [supabaseUrl, appUrl, ...allowedOrigins].filter((u) => !u.startsWith("https://"));
    if (bad.length) throw new Error("SUPABASE_URL, APP_URL and ALLOWED_ORIGINS must all be https (set NODE_ENV=development for local work)");
  }
  return {
    supabaseUrl,
    anonKey: need("SUPABASE_ANON_KEY"),
    serviceKey: need("SUPABASE_SERVICE_ROLE_KEY"),
    allowedOrigins,
    appUrl,
    secureCookies: secure,
    accessTtlSeconds: 900,
  };
}
