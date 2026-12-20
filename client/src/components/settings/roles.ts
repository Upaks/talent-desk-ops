/** Roles, in order of seniority (1 is the most senior). These mirror the server's rank rules (server/v2/team.ts and the SQL functions behind it). */
export const ROLES: { key: string; label: string; rank: number }[] = [
  { key: "admin", label: "Admin", rank: 1 },
  { key: "ceo", label: "CEO", rank: 2 },
  { key: "coo", label: "COO", rank: 3 },
  { key: "director", label: "Director", rank: 4 },
  { key: "projectManager", label: "Project Manager", rank: 5 },
  { key: "hiringManager", label: "Hiring Manager", rank: 6 },
];
export const RANK: Record<string, number> = Object.fromEntries(ROLES.map((r) => [r.key, r.rank]));
export const roleLabel = (k: string) => ROLES.find((r) => r.key === k)?.label ?? k;

/** Roles that must confirm with an authenticator app before using HireOS (use-auth.tsx MFA_ROLES). */
export const MFA_ROLES = ["admin", "ceo", "coo", "director"];

/** Who can do what, checked against the server's rank rules. Only list things that are enforced as written. */
export const ACCESS: { what: string; detail: string; upTo: number }[] = [
  { what: "Team, invitations and email wording", detail: "Invite, suspend and remove people ranked below you, change their role, and edit the emails HireOS sends.", upTo: 3 },
  { what: "Change and run workflows", detail: "Everyone can look at workflows. Only these roles can change or run them.", upTo: 3 },
  { what: "Offers and final decisions", detail: "Send and withdraw offers, add to the talent pool, reject, reopen or delete a candidate.", upTo: 4 },
  { what: "Publish jobs", detail: "Creating and editing a job draft is open to Project Managers and above.", upTo: 4 },
  { what: "Expected salary and percentile", detail: "See and enter the expected salary. Enter the assessment score and percentile.", upTo: 4 },
  { what: "Create and edit jobs, candidates, interviews and forms", detail: "Hiring Managers can open and read them but not change them.", upTo: 5 },
  { what: "Analytics pages", detail: "The Analytics pages are not shown to Hiring Managers.", upTo: 5 },
  { what: "Authenticator app at sign-in", detail: "Required before using HireOS.", upTo: 4 },
];
export const rolesUpTo = (n: number) => ROLES.filter((r) => r.rank <= n).map((r) => r.label);
