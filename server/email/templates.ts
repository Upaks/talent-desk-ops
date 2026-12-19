/** Email wording. Workspaces may override a template (admin/ceo/coo); these are the defaults. Plain text only: no HTML is ever sent. */
export const TEMPLATE_KEYS = ["welcome", "interview_invitation", "interview_confirmation", "rejection", "talent_pool", "offer", "assessment", "onboarding", "direct"] as const;
export type TemplateKey = (typeof TEMPLATE_KEYS)[number];
/** The words people may use as {{name}} in a template. */
export const TEMPLATE_VARS = ["candidateName", "jobTitle", "companyName", "senderName", "bookingLink", "offerUrl", "interviewTime"] as const;
export type TemplateVars = Partial<Record<(typeof TEMPLATE_VARS)[number], string>>;

export const DEFAULT_TEMPLATES: Record<TemplateKey, { subject: string; body: string }> = {
  welcome: { subject: "We received your application", body: "Hi {{candidateName}},\n\nThank you for applying to {{companyName}}. We have received your application and will be in touch.\n\nBest regards,\n{{senderName}}" },
  interview_invitation: { subject: "Interview invitation from {{companyName}}", body: "Hi {{candidateName}},\n\nThank you for your interest in {{jobTitle}} at {{companyName}}. We would like to invite you to an interview.\n\nPlease choose a time that suits you here:\n{{bookingLink}}\n\nThe link is personal to you, please do not share it.\n\nBest regards,\n{{senderName}}" },
  interview_confirmation: { subject: "Your interview with {{companyName}} is booked", body: "Hi {{candidateName}},\n\nYour interview is booked for {{interviewTime}}.\n\nIf you need to change it, just reply to this email.\n\nBest regards,\n{{senderName}}" },
  rejection: { subject: "Your application at {{companyName}}", body: "Hi {{candidateName}},\n\nThank you for the time you put into applying for {{jobTitle}} at {{companyName}}. After careful consideration we have decided not to move forward with your application.\n\nWe wish you the best in your search.\n\nBest regards,\n{{senderName}}" },
  talent_pool: { subject: "Your application at {{companyName}}", body: "Hi {{candidateName}},\n\nThank you for applying for {{jobTitle}} at {{companyName}}. We are not able to offer you this role right now, but we were impressed and would like to keep your details on file for future openings.\n\nBest regards,\n{{senderName}}" },
  offer: { subject: "Your offer from {{companyName}}", body: "Hi {{candidateName}},\n\nWe are pleased to offer you a position at {{companyName}} ({{jobTitle}}).\n\nYou can review the offer and respond here:\n{{offerUrl}}\n\nBest regards,\n{{senderName}}" },
  assessment: { subject: "Next step for {{jobTitle}}", body: "Hi {{candidateName}},\n\nThe next step in your application to {{companyName}} is a short assessment. We will send the details shortly.\n\nBest regards,\n{{senderName}}" },
  onboarding: { subject: "Welcome to {{companyName}}", body: "Hi {{candidateName}},\n\nWelcome to {{companyName}}! We will be in touch with the next steps.\n\nBest regards,\n{{senderName}}" },
  direct: { subject: "A message from {{companyName}}", body: "Hi {{candidateName}},\n\n{{senderName}}" },
};

const oneLine = (s: string) => s.replace(/[\r\n\u2028\u2029]+/g, " ").trim();

/** Fill in {{words}}. Unknown words become empty. The subject can never contain line breaks (header injection). */
export function renderTemplate(t: { subject: string; body: string }, vars: TemplateVars): { subject: string; text: string } {
  const fill = (s: string) => s.replace(/\{\{\s*([A-Za-z]+)\s*\}\}/g, (_m, k: string) => ((TEMPLATE_VARS as readonly string[]).includes(k) ? String(vars[k as keyof TemplateVars] ?? "") : ""));
  return { subject: oneLine(fill(t.subject)).slice(0, 300) || "Message from HireOS", text: fill(t.body).slice(0, 20_000) };
}
