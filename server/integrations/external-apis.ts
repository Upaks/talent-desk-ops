import { outboundJson } from "./outbound";

/** A person as an outside system describes them, before matching. Values are untrusted text. */
export interface ExternalContact {
  externalId: string; name: string; email?: string; phone?: string; location?: string;
  skills?: string[]; experienceYears?: number; expectedSalary?: string;
}
export interface AirtableMappings { name?: string; email?: string; phone?: string; location?: string; skills?: string; experienceYears?: string; expectedSalary?: string }

export interface ExternalApis {
  ghlContacts(apiKey: string, limit: number): Promise<ExternalContact[]>;
  airtableContacts(apiKey: string, baseId: string, table: string, mappings: AirtableMappings, limit: number): Promise<ExternalContact[]>;
}

/** Outside text is untrusted: drop control characters (a NUL byte would make Postgres reject the whole batch). */
export const clean = (s: string) => s.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "");
const str = (v: unknown, n: number): string | undefined => { const t = typeof v === "string" ? clean(v).trim() : typeof v === "number" ? String(v) : ""; return t ? t.slice(0, n) : undefined; };
const skillsOf = (v: unknown): string[] | undefined => {
  const arr = Array.isArray(v) ? v : typeof v === "string" ? v.split(/[,;]/) : [];
  const out = arr.map((x) => str(x, 60)).filter((x): x is string => !!x).slice(0, 50);
  return out.length ? out : undefined;
};
const years = (v: unknown): number | undefined => { const n = typeof v === "number" ? v : typeof v === "string" ? parseFloat(v) : NaN; return Number.isFinite(n) && n >= 0 && n <= 80 ? Math.round(n) : undefined; };

const DEFAULTS: Required<AirtableMappings> = { name: "Name", email: "Email", phone: "Phone", location: "Location", skills: "Skills", experienceYears: "Experience Years", expectedSalary: "Expected Salary" };
function field(fields: Record<string, unknown>, name: string): unknown {
  if (fields[name] !== undefined) return fields[name];
  const lower = name.toLowerCase();
  for (const k of Object.keys(fields)) if (k.toLowerCase() === lower) return fields[k];
  return undefined;
}

export function normalizeAirtable(records: any[], mappings: AirtableMappings): ExternalContact[] {
  const m = { ...DEFAULTS, ...Object.fromEntries(Object.entries(mappings).filter(([, v]) => typeof v === "string" && v)) } as Required<AirtableMappings>;
  const out: ExternalContact[] = [];
  for (const r of records) {
    const f = (r?.fields ?? {}) as Record<string, unknown>;
    const name = str(field(f, m.name), 300);
    if (typeof r?.id !== "string" || !name) continue;
    out.push({ externalId: r.id.slice(0, 100), name, email: str(field(f, m.email), 320), phone: str(field(f, m.phone), 60), location: str(field(f, m.location), 200),
      skills: skillsOf(field(f, m.skills)), experienceYears: years(field(f, m.experienceYears)), expectedSalary: str(field(f, m.expectedSalary), 100) });
  }
  return out;
}
export function normalizeGhl(contacts: any[]): ExternalContact[] {
  const out: ExternalContact[] = [];
  for (const c of contacts) {
    const name = str(c?.contactName, 300) ?? str([c?.firstName, c?.lastName].filter(Boolean).join(" "), 300);
    if (typeof c?.id !== "string" || !name) continue;
    out.push({ externalId: c.id.slice(0, 100), name, email: str(c.email, 320), phone: str(c.phone, 60), location: str([c.city, c.country].filter(Boolean).join(", "), 200) });
  }
  return out;
}

export function realExternalApis(): ExternalApis {
  return {
    async ghlContacts(apiKey, limit) {
      const all: any[] = []; let startAfterId = ""; let startAfter = "";
      for (let page = 0; page < 20 && all.length < limit; page++) {
        const qs = new URLSearchParams({ limit: "100", ...(startAfterId ? { startAfterId, startAfter } : {}) }).toString();
        const r = await outboundJson(`https://rest.gohighlevel.com/v1/contacts/?${qs}`, { hosts: ["rest.gohighlevel.com"], headers: { Authorization: `Bearer ${apiKey}` } });
        all.push(...(Array.isArray(r.contacts) ? r.contacts : []));
        if (!r.meta?.nextPageUrl || !r.meta?.startAfterId) break;
        startAfterId = String(r.meta.startAfterId); startAfter = String(r.meta.startAfter ?? "");
      }
      return normalizeGhl(all.slice(0, limit));
    },
    async airtableContacts(apiKey, baseId, table, mappings, limit) {
      if (!/^app[A-Za-z0-9]{10,30}$/.test(baseId) || !table || table.length > 100 || /^\.+$/.test(table)) return [];
      const all: any[] = []; let offset = "";
      for (let page = 0; page < 20 && all.length < limit; page++) {
        const qs = new URLSearchParams({ pageSize: "100", ...(offset ? { offset } : {}) }).toString();
        const r = await outboundJson(`https://api.airtable.com/v0/${baseId}/${encodeURIComponent(table)}?${qs}`, { hosts: ["api.airtable.com"], headers: { Authorization: `Bearer ${apiKey}` } });
        all.push(...(Array.isArray(r.records) ? r.records : []));
        if (!r.offset) break;
        offset = String(r.offset);
      }
      return normalizeAirtable(all.slice(0, limit), mappings);
    },
  };
}
