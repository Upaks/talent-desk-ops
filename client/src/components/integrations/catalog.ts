import { CalendarDays, Database, Mail, Slack, Sparkles, Table2, Upload, type LucideIcon } from "lucide-react";

export type Category = "scheduling" | "email" | "notifications" | "ai" | "import";
export const CATEGORIES: { key: Category; label: string }[] = [
  { key: "scheduling", label: "Scheduling" },
  { key: "email", label: "Email" },
  { key: "notifications", label: "Notifications" },
  { key: "ai", label: "AI" },
  { key: "import", label: "Bring in candidates" },
];

export type Key = "google-calendar" | "calendly" | "gmail" | "google-sheets" | "slack" | "openrouter" | "ghl" | "airtable" | "csv";

export interface Def {
  key: Key;
  /** The provider name stored by the server. CSV has none: it is a tool, not a connection. */
  provider: Exclude<Key, "csv"> | null;
  name: string;
  blurb: string;
  category: Category;
  icon: LucideIcon;
  /** One person connects their own account, or an admin connects it once for everyone. */
  scope: "person" | "workspace";
  /** Only admin, CEO and COO see and manage it (same rule as before). */
  adminOnly: boolean;
  does: string[];
  access: string[];
  needs: string;
  how: "google" | "calendly" | "secret" | "tool";
}

const GOOGLE_NOTE = "You sign in on Google's own page. HireOS never sees your Google password.";

export const DEFS: Def[] = [
  {
    key: "google-calendar", provider: "google-calendar", name: "Google Calendar", blurb: "Let candidates book a time when you are free.",
    category: "scheduling", icon: CalendarDays, scope: "person", adminOnly: false, how: "google",
    does: ["Gives you a personal booking link candidates can use to pick a time.", "Checks when you are busy so people can only book free times.", "Adds each booked interview to your calendar and sends the candidate an invite."],
    access: ["See when you are free or busy.", "View, create, edit and delete events on the calendars you can open, including their titles and guests.", "Your Google account email address."],
    needs: `A Google account. ${GOOGLE_NOTE}`,
  },
  {
    key: "calendly", provider: "calendly", name: "Calendly", blurb: "Keep interviews in step with bookings made in Calendly.",
    category: "scheduling", icon: CalendarDays, scope: "person", adminOnly: false, how: "calendly",
    does: ["Candidates still book on your HireOS booking page, using the working hours you set here.", "Hears about bookings and cancellations made in Calendly so interviews stay in step."],
    access: ["A Calendly token gives full access to your Calendly account. HireOS only uses it to read your profile and to create the webhook that reports bookings and cancellations.", "You can revoke the token in Calendly at any time."],
    needs: "A Calendly Personal Access Token that is allowed to create webhooks. It is stored encrypted and cannot be shown again.",
  },
  {
    key: "gmail", provider: "gmail", name: "Gmail", blurb: "Send emails to candidates from your own address.",
    category: "email", icon: Mail, scope: "person", adminOnly: false, how: "google",
    does: ["Sends emails to candidates from your address: interview invitations and confirmations, offers, rejections, assessments and welcome emails.", "Sends the emails your workflows write, when you own the workflow."],
    access: ["Send email on your behalf. HireOS cannot read your inbox.", "Your Google account email address."],
    needs: `A Google account. ${GOOGLE_NOTE}`,
  },
  {
    key: "google-sheets", provider: "google-sheets", name: "Google Sheets", blurb: "Bring candidates in from a spreadsheet you can open.",
    category: "import", icon: Table2, scope: "person", adminOnly: true, how: "google",
    does: ["Reads a sheet you choose and shows a preview before anything is added.", "Adds or updates the candidates you tick."],
    access: ["Read spreadsheets you can open. HireOS cannot change them.", "Your Google account email address."],
    needs: `A Google account. ${GOOGLE_NOTE}`,
  },
  {
    key: "slack", provider: "slack", name: "Slack", blurb: "Post a message in a channel when something happens.",
    category: "notifications", icon: Slack, scope: "workspace", adminOnly: true, how: "secret",
    does: ["Posts when an interview is scheduled, an offer is sent, accepted or declined, a job is posted, or someone applies.", "Posts from workflow steps that notify Slack."],
    access: ["Posts to one channel through an incoming webhook. It cannot read messages."],
    needs: "A Slack incoming webhook address (https://hooks.slack.com/services/…) for the channel you want. It is stored encrypted and cannot be shown again.",
  },
  {
    key: "openrouter", provider: "openrouter", name: "OpenRouter", blurb: "AI that reads résumés and rates how well a candidate fits a job.",
    category: "ai", icon: Sparkles, scope: "workspace", adminOnly: true, how: "secret",
    does: ["Reads a candidate's résumé and fills in their profile.", "Rates how well a candidate matches the job they applied for."],
    access: ["Résumé text, and the job's title, skills and description, are sent to OpenRouter, and on to the model you pick, when someone uses these features."],
    needs: "An OpenRouter API key. You can name a model; if you leave it blank HireOS uses its default. The key is stored encrypted and cannot be shown again. Changing keys needs your authenticator code.",
  },
  {
    key: "ghl", provider: "ghl", name: "GoHighLevel", blurb: "Bring contacts in from GoHighLevel.",
    category: "import", icon: Database, scope: "workspace", adminOnly: true, how: "secret",
    does: ["Reads your GoHighLevel contacts and shows a preview before anything is added.", "Adds or updates the contacts you tick as candidates."],
    access: ["Reads contacts with the API key you give."],
    needs: "A GoHighLevel API key. It is stored encrypted and cannot be shown again.",
  },
  {
    key: "airtable", provider: "airtable", name: "Airtable", blurb: "Bring records in from an Airtable table.",
    category: "import", icon: Database, scope: "workspace", adminOnly: true, how: "secret",
    does: ["Reads one table and shows a preview before anything is added.", "Adds or updates the records you tick as candidates."],
    access: ["Reads the table you name with the API key you give."],
    needs: "An Airtable API key, the base id (starts with app) and the table name (HireOS uses ‘Candidates’ if you leave it blank). The key is stored encrypted and cannot be shown again.",
  },
  {
    key: "csv", provider: null, name: "CSV file", blurb: "Add or update people from a file saved as CSV.",
    category: "import", icon: Upload, scope: "workspace", adminOnly: true, how: "tool",
    does: ["Reads a CSV file from your computer and lets you match its columns.", "Shows a preview, then adds or updates the people you tick."],
    access: ["Nothing is connected. The file is read once and is not kept."],
    needs: "A CSV file. There is nothing to connect.",
  },
];

export const defOf = (k: Key) => DEFS.find((d) => d.key === k)!;
