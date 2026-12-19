import { createHash } from "node:crypto";
import { and, eq, isNull, sql } from "drizzle-orm";
import { candidates } from "../../shared/app-schema";
import type { Tx } from "../tenant/tenant";
import type { AirtableMappings, ExternalApis, ExternalContact } from "./external-apis";

/** Read contacts from the connected service. Called with NO database transaction open. */
export function fetchExternalContacts(apis: ExternalApis, provider: "ghl" | "airtable", secrets: Record<string, string>, config: any, limit: number): Promise<ExternalContact[]> {
  return provider === "ghl"
    ? apis.ghlContacts(secrets.apiKey, limit)
    : apis.airtableContacts(secrets.apiKey, String(config?.baseId), String(config?.tableName || "Candidates"), (config?.fieldMappings ?? {}) as AirtableMappings, limit);
}

export type ImportProvider = "ghl" | "airtable" | "csv" | "google-sheets";
export type ImportAction = "update" | "create" | "skip";
export interface PlanItem { externalId: string; name: string; action: ImportAction; reason: string; fields: string[] }
export interface ImportPlan { hash: string; items: PlanItem[]; summary: { contacts: number; updates: number; creates: number; skipped: number }; contacts: Map<string, ExternalContact> }

type Row = { id: string; email: string; phone: string | null; location: string | null; ghlContactId: string | null; skills: string[]; experienceYears: number | null; expectedSalary: string | null };

/**
 * Match outside contacts to existing candidates by EMAIL (never by name: two people can share a name).
 * Existing candidates only get empty fields filled in; status, decisions and anything a person typed are never overwritten.
 */
export async function planImport(tx: Tx, accountId: string, provider: ImportProvider, contacts: ExternalContact[]): Promise<ImportPlan> {
  const rows: Row[] = await tx.select({ id: candidates.id, email: candidates.email, phone: candidates.phone, location: candidates.location, ghlContactId: candidates.ghlContactId,
    skills: candidates.skills, experienceYears: candidates.experienceYears, expectedSalary: candidates.expectedSalary })
    .from(candidates).where(and(eq(candidates.accountId, accountId), isNull(candidates.deletedAt), sql`${candidates.anonymizedAt} is null`)).limit(20_000) as Row[];
  // people who were deleted or erased must not come back through an import
  const wanted = Array.from(new Set(contacts.map((c) => c.email?.toLowerCase()).filter((e): e is string => !!e))).slice(0, 5000);
  const removed = new Set(wanted.length ? (await tx.execute(sql`select email from app.removed_emails((select array_agg(x) from jsonb_array_elements_text(${JSON.stringify(wanted)}::jsonb) x))`)).rows.map((x: any) => x.email as string) : []);
  const byEmail = new Map<string, Row[]>();
  for (const r of rows) { const k = r.email.toLowerCase(); byEmail.set(k, [...(byEmail.get(k) ?? []), r]); }
  const items: PlanItem[] = []; const map = new Map<string, ExternalContact>(); const seen = new Set<string>();
  for (const c of contacts) {
    if (seen.has(c.externalId)) continue;
    seen.add(c.externalId); map.set(c.externalId, c);
    const email = c.email?.toLowerCase();
    if (!email || !/^[\x21-\x7e]+@[\x21-\x7e]+\.[\x21-\x7e]+$/.test(email) || email.indexOf("@") !== email.lastIndexOf("@")) { items.push({ externalId: c.externalId, name: c.name, action: "skip", reason: "No usable email address", fields: [] }); continue; }
    const matches = byEmail.get(email);
    if (!matches && removed.has(email)) { items.push({ externalId: c.externalId, name: c.name, action: "skip", reason: "Previously removed from HireOS", fields: [] }); continue; }
    if (!matches) { items.push({ externalId: c.externalId, name: c.name, action: "create", reason: "Not in HireOS yet", fields: [] }); continue; }
    const fields = new Set<string>();
    for (const m of matches) {
      if (provider === "ghl" && !m.ghlContactId) fields.add("ghlContactId");
      if (!m.phone && c.phone) fields.add("phone");
      if (!m.location && c.location) fields.add("location");
      if (!m.skills.length && c.skills?.length) fields.add("skills");
      if (m.experienceYears === null && c.experienceYears !== undefined) fields.add("experienceYears");
      if (!m.expectedSalary && c.expectedSalary) fields.add("expectedSalary");
    }
    items.push(fields.size ? { externalId: c.externalId, name: c.name, action: "update", reason: "Fills empty fields", fields: Array.from(fields) } : { externalId: c.externalId, name: c.name, action: "skip", reason: "Already up to date", fields: [] });
  }
  const count = (a: ImportAction) => items.filter((i) => i.action === a).length;
  // the hash covers the values too, so a different file with the same emails cannot be applied under an old preview
  const hash = createHash("sha256").update(JSON.stringify(items.map((i) => { const c = map.get(i.externalId)!; return [i.externalId, i.action, i.fields, c.name, c.phone, c.location, c.skills, c.experienceYears, c.expectedSalary]; }))).digest("hex").slice(0, 32);
  return { hash, items, contacts: map, summary: { contacts: contacts.length, updates: count("update"), creates: count("create"), skipped: count("skip") } };
}

export const MAX_CREATES = 200;

export async function applyImport(tx: Tx, accountId: string, provider: ImportProvider, plan: ImportPlan, o: { createIds: Set<string>; jobId: string | null }): Promise<{ updated: number; created: number; duplicates: number; cappedCreates: number }> {
  let updated = 0, created = 0, duplicates = 0, cappedCreates = 0;
  for (const it of plan.items) {
    const c = plan.contacts.get(it.externalId)!;
    if (it.action === "update") {
      const matches = await tx.select().from(candidates).where(and(eq(candidates.accountId, accountId), isNull(candidates.deletedAt), sql`${candidates.anonymizedAt} is null`, sql`lower(${candidates.email}::text) = ${c.email!.toLowerCase()}`));
      let touched = false;
      for (const m of matches) {
        const set: Partial<typeof candidates.$inferInsert> = {};
        if (provider === "ghl" && !m.ghlContactId) set.ghlContactId = c.externalId;
        if (!m.phone && c.phone) set.phone = c.phone;
        if (!m.location && c.location) set.location = c.location;
        if (!m.skills.length && c.skills?.length) set.skills = c.skills;
        if (m.experienceYears === null && c.experienceYears !== undefined) set.experienceYears = c.experienceYears;
        if (!m.expectedSalary && c.expectedSalary) set.expectedSalary = c.expectedSalary;
        if (Object.keys(set).length) { await tx.update(candidates).set(set).where(and(eq(candidates.id, m.id), eq(candidates.accountId, accountId))); touched = true; }
      }
      if (touched) updated++; // counts people, not rows
    } else if (it.action === "create" && o.createIds.has(it.externalId) && created + duplicates >= MAX_CREATES) {
      cappedCreates++;
    } else if (it.action === "create" && o.createIds.has(it.externalId)) {
      const r = await tx.insert(candidates).values({ accountId, name: c.name, email: c.email!, jobId: o.jobId, phone: c.phone ?? null, location: c.location ?? null, source: provider,
        skills: c.skills ?? [], experienceYears: c.experienceYears ?? null, expectedSalary: c.expectedSalary ?? null, ghlContactId: provider === "ghl" ? c.externalId : null }).onConflictDoNothing().returning({ id: candidates.id });
      if (r.length) created++; else duplicates++;
    }
  }
  return { updated, created, duplicates, cappedCreates };
}
