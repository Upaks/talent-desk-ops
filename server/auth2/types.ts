import type { AuthClaims } from "./jwt";
import { MEMBER_ROLES, ROLE_RANK } from "../../shared/app-constants";

export type MemberRole = (typeof MEMBER_ROLES)[number];
export const rankOf = (role: string): number => (ROLE_RANK as Record<string, number>)[role] ?? 99;
/** Roles at or above this rank (owner, admin, ceo, coo, director) must use MFA. */
export const MFA_MAX_RANK = 4;

declare global {
  namespace Express {
    interface Request {
      auth?: AuthClaims;
      /** Raw session tokens from the cookies (after any refresh), for calls made on the user's behalf. */
      sessionTokens?: { access: string; refresh?: string };
      memberships?: Array<{ accountId: string; accountName: string; role: MemberRole }>;
      /** The workspace this request acts in: resolved from membership every request, never trusted from the client. */
      tenant?: { accountId: string; accountName: string; role: MemberRole };
    }
  }
}
