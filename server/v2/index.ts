import type { Express, RequestHandler } from "express";
import { requireTenant } from "../auth2/authenticate";
import { createJobsRouter, type JobsDeps } from "./jobs";
import { createFormTemplatesRouter } from "./form-templates";
import { createPublicRouter, type PublicDeps } from "./public";
import { createCandidatesRouter } from "./candidates";
import { createCommentsRouter, createMembersRouter } from "./comments";
import type { ResumeStore } from "./resume-store";
import { createOffersRouter, createPublicOffersRouter } from "./offers";
import { createInterviewsRouter } from "./interviews";
import { createWebhooksRouter } from "./webhooks";
import { createIntegrationsRouter } from "./integrations";
import { createConnectorsRouter } from "./connectors";
import { createImportsRouter } from "./imports";
import { createTeamRouter, type TeamMailer } from "./team";
import { createAiRouter } from "./ai";
import type { ExternalApis } from "../integrations/external-apis";
import type { SlackSender } from "../integrations/slack";
import type { AiClient } from "../ai/resume-ai";
import { createCalendarRouter, createOAuthCallbackRouter, createPublicBookingRouter, type CalendarDeps } from "./calendar";
import type { CalendarProviders } from "./calendar-providers";
import type { Keyring } from "../secrets/keyring";
import { createAnalyticsRouter } from "./analytics";
import { workspaceAiKey } from "./ai";
import { describeJob } from "../ai/resume-ai";
import { withTenant } from "../tenant/tenant";
import { sql } from "drizzle-orm";
import { createActivityRouter } from "./activity";
import { createSystemRouter, createWorkflowsRouter } from "./workflows";
import { createEmailTemplatesRouter, createNotificationsRouter } from "./messaging";
import { dbErrorHandler } from "./http";

export interface V2Options extends Pick<PublicDeps, "verifyCaptcha"> {
  resumeStore: ResumeStore;
  contractStore: ResumeStore;
  /** Public site address for links in emails and the offer acceptance link. */
  appUrl: string;
  /** Encryption keys for integration secrets (see server/secrets/keyring.ts). */
  keyring: Keyring;
  /** Google Calendar and Calendly clients (realProviders() in production, fakes in tests). */
  calendarProviders: CalendarProviders;
  /** HMAC key for OAuth state values, derived from the signing key with a label. */
  oauthStateKey: Buffer;
  secureCookies: boolean;
  /** Outside services: CRM import, Slack, AI (real clients in production, fakes in tests). */
  connectors: { apis: ExternalApis; slack: SlackSender; ai: AiClient; extractText: (pdf: Buffer) => Promise<string> };
  authenticate: RequestHandler;
  rateLimit: RequestHandler;
  /** For pages opened from an emailed link (apply, booking, offer). Falls back to rateLimit. */
  publicRateLimit?: RequestHandler;
  /** Sends invitation emails (the same mailer as sign-up). */
  mailer: TeamMailer;
  describe?: JobsDeps["describe"];
  /** "/api" at cutover; use another prefix to run beside the legacy routes. */
  prefix?: string;
}

/** Phase 4a-4d: jobs, forms, public apply, candidates, comments, interviews, evaluations, calendar webhooks, offers on the new tables. NOT wired into server/index.ts until cutover. */
export function mountV2(app: Express, o: V2Options) {
  const p = o.prefix ?? "/api";
  const common = { authenticate: o.authenticate, requireTenant };
  // AI job description: uses the workspace's own OpenRouter key. No key, no budget left or any failure = null (the plain template is used)
  const describe: JobsDeps["describe"] = o.describe ?? (async (ctx, brief) => {
    const key = await workspaceAiKey(o.keyring, ctx.accountId);
    if (!key) return null;
    const ok = await withTenant(ctx, async (tx) => ((await tx.execute(sql`select app.ai_reserve(200::int, 30::int) as ok`)).rows[0] as { ok: boolean }).ok);
    if (!ok) return null;
    return describeJob(o.connectors.ai, key.apiKey, key.model, brief);
  });
  app.use(`${p}/jobs`, createJobsRouter({ ...common, describe }));
  app.use(`${p}/form-templates`, createFormTemplatesRouter(common));
  app.use(`${p}/public`, createPublicRouter({ verifyCaptcha: o.verifyCaptcha, rateLimit: o.publicRateLimit ?? o.rateLimit, resumeStore: o.resumeStore }));
  app.use(`${p}/candidates`, createCandidatesRouter({ ...common, resumeStore: o.resumeStore, appUrl: o.appUrl }));
  app.use(`${p}/comments`, createCommentsRouter(common));
  app.use(`${p}/members`, createMembersRouter(common));
  app.use(`${p}/interviews`, createInterviewsRouter(common));
  app.use(`${p}/webhooks`, createWebhooksRouter(o.publicRateLimit ?? o.rateLimit, o.keyring));
  const cal: CalendarDeps = { authenticate: o.authenticate, requireTenant, rateLimit: o.rateLimit, verifyCaptcha: o.verifyCaptcha, keyring: o.keyring, providers: o.calendarProviders, appUrl: o.appUrl, stateKey: o.oauthStateKey, secureCookies: o.secureCookies, oauthPath: `${p}/oauth` };
  app.use(`${p}/calendar`, createCalendarRouter(cal));
  app.use(`${p}/oauth`, createOAuthCallbackRouter({ ...cal, rateLimit: o.publicRateLimit ?? o.rateLimit })); // anyone can reach the callback: keep the per-IP limit
  app.use(`${p}/public/booking`, createPublicBookingRouter({ ...cal, rateLimit: o.publicRateLimit ?? o.rateLimit }));
  app.use(`${p}/connectors`, createConnectorsRouter({ authenticate: o.authenticate, requireTenant, rateLimit: o.rateLimit, keyring: o.keyring, apis: o.connectors.apis, slack: o.connectors.slack }));
  app.use(`${p}/team`, createTeamRouter({ ...common, rateLimit: o.rateLimit, mailer: o.mailer, appUrl: o.appUrl }));
  app.use(`${p}/imports`, createImportsRouter({ authenticate: o.authenticate, requireTenant, rateLimit: o.rateLimit, keyring: o.keyring, google: o.calendarProviders.google }));
  app.use(`${p}/ai`, createAiRouter({ authenticate: o.authenticate, requireTenant, rateLimit: o.rateLimit, keyring: o.keyring, ai: o.connectors.ai, resumeStore: o.resumeStore, extractText: o.connectors.extractText }));
  app.use(`${p}/integrations`, createIntegrationsRouter({ ...common, rateLimit: o.rateLimit, keyring: o.keyring, appUrl: o.appUrl }));
  app.use(`${p}/offers`, createOffersRouter({ ...common, contractStore: o.contractStore, appUrl: o.appUrl }));
  app.use(`${p}/public/offers`, createPublicOffersRouter({ rateLimit: o.publicRateLimit ?? o.rateLimit, contractStore: o.contractStore }));
  app.use(`${p}/email-templates`, createEmailTemplatesRouter(common));
  app.use(`${p}/workflows`, createWorkflowsRouter(common));
  app.use(`${p}/analytics`, createAnalyticsRouter(common));
  app.use(`${p}/activity`, createActivityRouter(common));
  app.use(`${p}/system`, createSystemRouter(common));
  app.use(`${p}/notifications`, createNotificationsRouter(common));
  app.use(p, dbErrorHandler);
}
