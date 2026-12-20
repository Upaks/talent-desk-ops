# HireOS

**Hiring, organised.** HireOS is a full-stack applicant tracking system (ATS) for small and mid-sized hiring teams. It keeps job postings, candidates, interviews, application forms, automations and reporting in one workspace, with access that follows each person's role.

<img src="assets/screenshots/dashboard.png" alt="HireOS dashboard" width="600">

## Contents

1. [Project introduction](#1-project-introduction)
2. [Live application](#2-live-application)
3. [Product capabilities](#3-product-capabilities)
4. [Application screenshots](#4-application-screenshots)
5. [Application architecture](#5-application-architecture)
6. [Security and protection](#6-security-and-protection)
7. [Project structure](#7-project-structure)
8. [Configuration and deployment](#8-configuration-and-deployment)
9. [Status](#9-status)

## 1. Project introduction

HireOS covers the path from an open role to a signed offer: a hiring request becomes a job posting, applicants arrive through a branded form, the team screens and interviews them, and an approved offer goes out and is accepted online. Email, calendar and chat integrations and a workflow engine take care of the repetitive follow-up.

**Intended users**

| Who | What they do in HireOS |
| --- | --- |
| Recruiters and hiring managers | Post roles, screen candidates, schedule interviews, record feedback |
| Directors and executives (CEO, COO) | Review hiring numbers, approve offers, manage the workspace |
| Workspace administrators | Invite people, assign roles, connect integrations, set email wording |
| Applicants | Apply through a public form, book an interview slot, accept an offer |

It is built as a portfolio and side project. It is a working application, not a hosted service with support or guarantees.

## 2. Live application

A hosted demo is planned.

- **Live URL:** not published yet. This section will be updated when a public deployment exists.
- Anyone who tries it will create their own workspace by signing up; there is no shared demo login.

## 3. Product capabilities

| Area | What it does |
| --- | --- |
| **Dashboard** | A daily desk view: what needs attention, today's schedule, pipeline snapshot, open roles and where applicants come from. |
| **Job postings** | Create, edit, publish and close roles with a hiring intake, previews and an approval trail. An optional AI assistant can draft a job description from the intake. |
| **Candidates** | Track every applicant through the pipeline, with résumés, notes, comments, email history, stage changes and the full application. Admin, CEO and COO can permanently erase a candidate's personal data. |
| **Interviews** | Schedule, reschedule and reassign interviews, send invitations, share a booking link and collect structured feedback. |
| **Forms** | Build branded application forms with a live preview, themes, share links and a responses view. |
| **Offers** | Send offers after executive sign-off; the candidate accepts or declines on a secure link. |
| **Analytics** | Funnel, application pace, interview activity, sources, per-job results and time to hire, filtered by date range and job. |
| **Workflows** | Start on a status change, a scheduled or finished interview, or by hand; then send emails, post to Slack, set a status, wait, or continue only if a condition holds. Every run is recorded. |
| **Integrations** | Google Calendar, Calendly, Gmail, Google Sheets, Slack, GoHighLevel, Airtable, AI résumé assistance and CSV import. |
| **Notifications** | A shared activity feed for the workspace. |
| **Final approvals** | An executive sign-off step before an offer goes out. |
| **Team and settings** | Invite people, assign roles, edit email wording with a live preview, rename or add workspaces, change password, view the activity log. |

### Roles

Admin, CEO, COO, Director, Project Manager and Hiring Manager. What each person can see and change follows their role. Workspace settings are limited to Admin, CEO and COO.

## 4. Application screenshots

> The screenshots show the real interface running against **made-up sample data** (the names, companies and numbers are invented). No real accounts or personal data appear.

### Dashboard
<img src="assets/screenshots/dashboard.png" alt="Dashboard with hiring pipeline, items needing attention and open roles" width="600">

### Job postings
<img src="assets/screenshots/jobs.png" alt="Job postings list with status, applicant counts and filters" width="600">

### Candidates
<img src="assets/screenshots/candidates.png" alt="Candidate list with stage, job match and application date" width="600">

### Interviews
<img src="assets/screenshots/interviews.png" alt="Interview schedule grouped by day with status and interviewer" width="600">

### Analytics
<img src="assets/screenshots/analytics.png" alt="Analytics with hiring funnel and outcome breakdown" width="600">

### Forms
<img src="assets/screenshots/forms.png" alt="Application forms list showing which jobs use each form" width="600">

### Workflows
<img src="assets/screenshots/workflows.png" alt="Workflow list with triggers, steps and latest run result" width="600">

## 5. Application architecture

| Layer | Technology | Responsibility |
| --- | --- | --- |
| Client | React 18, TypeScript, Vite, Tailwind CSS, shadcn/ui (Radix), TanStack Query, wouter | Single-page app; all data comes from the API |
| API server | Node.js, Express, TypeScript, Zod | Authentication, role checks, validation, business rules, public pages (apply, booking, offer acceptance) |
| Database | PostgreSQL on Supabase, Drizzle ORM and SQL | Application data under row-level security |
| Identity | Supabase Auth | Sign-up, password sign-in, password reset, authenticator-app MFA |
| File storage | Supabase Storage (private buckets) | Résumés and offer documents |
| Background worker | Separate Node process | Sends queued email and Slack messages, advances workflow steps, runs imports and storage clean-up |
| Mail | SMTP (nodemailer) for system emails; each user's connected Gmail for candidate emails | Account and invitation emails; messages to candidates |

```mermaid
flowchart LR
  Browser["Browser<br/>React single-page app"] -->|"HTTPS, cookie session"| API["Express API server"]
  Applicant["Applicant<br/>(public pages)"] -->|HTTPS| API
  API --> DB[("PostgreSQL<br/>row-level security")]
  API --> Auth["Supabase Auth"]
  API --> Store[("Supabase Storage<br/>private buckets")]
  API --> SMTP["SMTP provider<br/>system emails"]
  Worker["Background worker"] --> DB
  Worker --> Gmail["Gmail / Slack / Calendar APIs"]
  API --> Ext["Integrations<br/>Google, Calendly, Slack, Sheets, AI"]
```

In production the API server also serves the built client, so the browser talks to a single origin.

## 6. Security and protection

The list below covers what is implemented in the code. It is not a certification or an audit result, and no system is "fully secure".

**Sign-in and sessions**
- Sessions are held in httpOnly cookies set by the server (SameSite=Strict, `__Host-`/`__Secure-` prefixes in production); tokens are not kept in browser storage.
- Access tokens are verified against the identity provider's public signing keys (asymmetric keys only).
- Authenticator-app (TOTP) MFA is required for Admin, CEO, COO and Director roles.
- Password change and MFA checks are rate limited per user; failed-password attempts are counted per user.
- Sign-up and password-reset responses do not reveal whether an email address already has an account.

**Request protection**
- A CSRF guard requires a custom header and checks the request origin against an allow-list.
- Helmet sets security headers, including a Content-Security-Policy and HSTS in production.
- Rate limits apply globally and separately to sign-in, session, per-user work, MFA and public endpoints.
- Inputs are validated with Zod; user-supplied HTML is sanitised; people's names are checked for markup, links and hidden characters.
- Public application forms are protected by Cloudflare Turnstile.
- Server-side requests to user-supplied URLs go through an SSRF guard (HTTPS only, public addresses only, address re-checked at connect time).
- Webhook deliveries from Calendly are verified by HMAC signature with a time tolerance.

**Data protection**
- Row-level security is enabled and forced on application tables, with separate database roles for the API, the worker and public pages; each request carries a short-lived signed tenant context, so one workspace cannot read another's rows.
- Integration credentials are encrypted at rest with AES-256-GCM, with key versioning and the row identity bound into the ciphertext.
- Résumé and offer files live in private storage buckets, accepted as PDF only (content is checked, not just the file name), with size limits, and are served through short-lived signed links.
- Offer, booking and invitation links use random tokens; offer and invitation tokens are stored only as hashes.
- The audit log is append-only for the application, and the Settings activity log reads from it.
- Candidate data can be erased on request by Admin, CEO or COO (personal fields are anonymised, files removed, pending messages and interviews cancelled).

**Not covered (planned or out of scope)**
- No formal compliance certification (SOC 2, ISO 27001) and no claim of GDPR compliance; a privacy notice and data-processing terms would be needed for real use.
- No automated database backup or monitoring set-up is included in this repository.
- Database integration tests need a local Supabase/Docker stack and are not part of the default test run.

## 7. Project structure

```
client/                 React single-page app
  src/pages/            One file per screen
  src/components/       Feature components (jobs, candidates, interviews, forms, settings, ...) and shadcn/ui
  src/hooks, lib, types Shared hooks, helpers and types
server/
  v2-app.ts             Server entry point: middleware, routes, mail setup
  v2/                   API routers (jobs, candidates, interviews, forms, offers, analytics, workflows, ...)
  auth2/                Cookie sessions, token verification, CSRF guard, sign-in routes
  security/             Rate limits, sanitising, Turnstile, SSRF guard, upload checks, startup checks
  secrets/              Encryption of integration credentials
  tenant/               Per-request tenant context for row-level security
  email/                Email layout and wording (system and candidate emails)
  integrations/         Google, Slack and import helpers
  ai/                   Optional AI assistance (job descriptions, résumé analysis)
  worker/               Background worker (outbox, workflows, scheduled jobs)
shared/                 Constants and types shared by client and server
scripts/                Local development scripts
```

## 8. Configuration and deployment

HireOS is not plug-and-play. Running your own copy needs accounts and settings you create yourself; this section lists what is needed, not the values.

**Requirements**
- Node.js and npm
- A Supabase project (Postgres, Auth and Storage). The database schema is not included in this repository.
- An SMTP account for system emails (sign-up confirmation, password reset, invitations)
- A Cloudflare Turnstile site for the public application form
- Optional: Google Cloud OAuth client (Gmail and Calendar), Slack, Calendly, an OpenRouter key for AI features

**Configuration** is read from environment variables. The main groups are database connection, Supabase project and keys, application URL and allowed origins, session and encryption secrets, SMTP settings, and Turnstile keys. The server refuses to start in production when required settings are missing.

**Commands**

| Command | Purpose |
| --- | --- |
| `npm install` | Install dependencies |
| `npm run dev` | Start the server with the client for local development |
| `npm run worker` | Start the background worker (run alongside the server) |
| `npm run build` | Build the client |
| `npm start` | Start the production server (serves the built client) |
| `npm run check` | Type-check |
| `npm test` | Run the unit tests |

**Deployment.** Any Node host can run the server (`npm install && npm run build`, then `npm start`). The worker is a separate process and is only needed for sending queued email, Slack messages and workflow steps. A public demo deployment is planned; see [Live application](#2-live-application).

## 9. Status

Under active development as a portfolio project.
