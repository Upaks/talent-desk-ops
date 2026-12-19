import { sql } from "drizzle-orm";
import { withTenant } from "../tenant/tenant";
import type { MemberRole } from "./types";

export interface Membership { accountId: string; accountName: string; role: MemberRole }

/** Database calls the auth layer needs; injectable so middleware can be unit-tested without a database. */
export interface TenantApi {
  listMemberships(userId: string): Promise<Membership[]>;
  lastActiveAccount(userId: string): Promise<string | null>;
  ensureProfile(userId: string, fullName: string | null): Promise<void>;
  createAccount(userId: string, name: string): Promise<string>;
  acceptInvitation(userId: string, token: string): Promise<string>;
  setLastActive(userId: string, accountId: string): Promise<void>;
  fullName(userId: string): Promise<string | null>;
}

export const dbTenantApi: TenantApi = {
  async listMemberships(userId) {
    const r = await withTenant({ userId, accountId: null }, (tx) => tx.execute(sql`select account_id, account_name, role from app.app_memberships()`));
    return r.rows.map((x: any) => ({ accountId: x.account_id, accountName: x.account_name, role: x.role }));
  },
  async lastActiveAccount(userId) {
    const r = await withTenant({ userId, accountId: null }, (tx) => tx.execute(sql`select app.my_last_active_account() as id`));
    return (r.rows[0] as any)?.id ?? null;
  },
  async ensureProfile(userId, fullName) {
    await withTenant({ userId, accountId: null }, (tx) => tx.execute(sql`select app.create_profile(${fullName}::text)`));
  },
  async createAccount(userId, name) {
    const r = await withTenant({ userId, accountId: null }, (tx) => tx.execute(sql`select app.create_account(${name}::text) as id`));
    return (r.rows[0] as any).id;
  },
  async acceptInvitation(userId, token) {
    const r = await withTenant({ userId, accountId: null }, (tx) => tx.execute(sql`select app.accept_invitation(${token}::text) as id`));
    return (r.rows[0] as any).id;
  },
  async fullName(userId) {
    const r = await withTenant({ userId, accountId: null }, (tx) => tx.execute(sql`select full_name from app.profiles where id = ${userId}::uuid`));
    return ((r.rows[0] as any)?.full_name as string | null) ?? null;
  },
  async setLastActive(userId, accountId) {
    await withTenant({ userId, accountId }, (tx) => tx.execute(sql`update app.profiles set last_active_account_id = ${accountId} where id = ${userId}`));
  },
};
