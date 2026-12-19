# HireOS

**Hiring, organised.** HireOS is a full-stack applicant tracking system for small and mid-sized hiring teams. It brings job postings, candidates, interviews, application forms, automations and reporting into one workspace, with role-based access for everyone on the team.

## Features

| Area | What it does |
| --- | --- |
| **Dashboard** | A daily desk view: what needs attention, today's schedule, pipeline snapshot, open roles and where applicants come from. |
| **Job postings** | Create, edit, publish and close roles with a hiring intake, previews and an approval trail. |
| **Candidates** | Track every applicant through the pipeline, with resumes, notes, comments, email history, stage changes and the full application. |
| **Interviews** | Schedule, reschedule and reassign interviews, send invitations, share a booking link and collect structured feedback. |
| **Forms** | Build branded application forms with a live preview, themes, share links and a responses view. |
| **Analytics** | Funnel, application pace, interview activity, sources, per-job results and time to hire, filtered by date range and job. |
| **Workflows** | Automate follow-ups: start on a status change, a scheduled or finished interview, or by hand, then send emails, post to Slack, set a status, wait, or continue only if a condition holds. Every run is recorded. |
| **Integrations** | Google Calendar, Calendly, Gmail, Google Sheets, Slack, GoHighLevel, Airtable, AI resume assistance and CSV import. |
| **Notifications** | A shared activity feed for the workspace. |
| **Final approvals** | An executive sign-off step before an offer goes out. |
| **Team and settings** | Invite people, assign roles, manage email templates and workspace settings. |

### Roles

Admin, CEO, COO, Director, Project Manager and Hiring Manager. What each person can see and change follows their role.

## Tech stack

- **Frontend:** React 18, TypeScript, Vite, Tailwind CSS, shadcn/ui, TanStack Query, wouter
- **Backend:** Node.js, Express, TypeScript, Zod validation
- **Data:** PostgreSQL on Supabase, with Supabase Auth and Storage
- **Background worker:** a separate process that sends queued email and Slack messages and runs workflow steps
- **Security:** cookie-based sessions, database-level row security, encrypted integration credentials, rate limiting, Cloudflare Turnstile on public forms

## Status

Under active development.
