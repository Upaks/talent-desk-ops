import { clean, type ExternalContact } from "./external-apis";

/** Limits for spreadsheet-style imports. Anything bigger is refused rather than half-read. */
export const TABLE_LIMITS = { maxBytes: 1_500_000, maxRows: 2000, maxCols: 60, maxCell: 2000 } as const;

export class TableError extends Error { constructor(m: string) { super(m); this.name = "TableError"; } }

/** A small RFC-4180 reader: quotes, doubled quotes, line breaks inside quotes, BOM, and comma / semicolon / tab separators. */
export function parseCsv(input: string): string[][] {
  if (input.length > TABLE_LIMITS.maxBytes) throw new TableError("That file is too large (limit about 1.5 MB).");
  let text = input.replace(/^\uFEFF/, "");
  const firstLine = text.split(/\r\n|\n|\r/, 1)[0] ?? "";
  const count = (ch: string) => { let n = 0, q = false; for (const c of firstLine) { if (c === '"') q = !q; else if (!q && c === ch) n++; } return n; };
  const delim = [",", ";", "\t"].map((d) => [d, count(d)] as const).sort((a, b) => b[1] - a[1])[0];
  const sep = delim[1] > 0 ? delim[0] : ",";
  const rows: string[][] = []; let row: string[] = [], cell = "", q = false, i = 0;
  const endRow = () => { row.push(cell); cell = ""; if (row.some((c) => c.trim() !== "")) rows.push(row); row = []; if (rows.length > TABLE_LIMITS.maxRows + 1) throw new TableError(`Too many rows (limit ${TABLE_LIMITS.maxRows}).`); };
  for (; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c;
    } else if (c === '"' && cell === "") q = true;
    else if (c === sep) { row.push(cell); cell = ""; if (row.length > TABLE_LIMITS.maxCols) throw new TableError(`Too many columns (limit ${TABLE_LIMITS.maxCols}).`); }
    else if (c === "\n" || c === "\r") { if (c === "\r" && text[i + 1] === "\n") i++; endRow(); }
    else cell += c;
  }
  if (q) throw new TableError("The file has an unclosed quote. Check it and try again.");
  if (cell !== "" || row.length) endRow();
  return rows;
}

export const FIELDS = ["name", "firstName", "lastName", "email", "phone", "location", "skills", "experienceYears", "expectedSalary"] as const;
export type Field = (typeof FIELDS)[number];
/** field -> 0-based column number */
export type Mapping = Partial<Record<Field, number>>;

const SYNONYMS: Record<Field, string[]> = {
  name: ["name", "full name", "fullname", "candidate", "candidate name", "applicant", "contact name"],
  firstName: ["first name", "firstname", "given name", "first"],
  lastName: ["last name", "lastname", "surname", "family name", "last"],
  email: ["email", "e-mail", "email address", "e-mail address", "mail"],
  phone: ["phone", "phone number", "mobile", "mobile number", "telephone", "tel", "cell"],
  location: ["location", "city", "address", "country", "town", "region"],
  skills: ["skills", "skill", "key skills", "tags"],
  experienceYears: ["experience", "experience years", "years of experience", "years", "yoe"],
  expectedSalary: ["expected salary", "salary", "salary expectation", "desired salary", "expected pay"],
};
const norm = (s: string) => s.toLowerCase().replace(/[_\-.]+/g, " ").replace(/\s+/g, " ").trim();

/** Guess which column is which from the header row. The person can change it in the screen. */
export function suggestMapping(headers: string[]): Mapping {
  const m: Mapping = {}; const used = new Set<number>();
  for (const f of FIELDS) {
    const idx = headers.findIndex((h, i) => !used.has(i) && SYNONYMS[f].map(norm).includes(norm(h)));
    if (idx >= 0) { m[f] = idx; used.add(idx); }
  }
  return m;
}

/** Cells that start like a formula are neutralised, so a later export to a spreadsheet cannot run them. */
const safeText = (s: string, n: number, allowPlus = false): string | undefined => {
  let t = clean(s).trim();
  const bad = allowPlus ? /^[=@\-\t\r\s]+/ : /^[=+\-@\t\r\s]+/; // repeat until the first character is safe ("- =cmd" must not survive)
  while (bad.test(t)) t = t.replace(bad, "");
  return t ? t.slice(0, n) : undefined;
};

export function validateMapping(m: Mapping, cols: number): string | null {
  for (const [k, v] of Object.entries(m)) {
    if (!(FIELDS as readonly string[]).includes(k) || !Number.isInteger(v) || (v as number) < 0 || (v as number) >= cols) return "A column choice is out of range.";
  }
  if (m.email === undefined) return "Choose which column holds the email address.";
  if (m.name === undefined && m.firstName === undefined && m.lastName === undefined) return "Choose which column holds the name.";
  return null;
}

/** Turn rows (below the header) into contacts. Rows without a name are dropped; rows without a usable email are kept so the preview can show why they are skipped. */
export function rowsToContacts(rows: string[][], m: Mapping): { contacts: ExternalContact[]; droppedNoName: number; duplicatesInFile: number } {
  const out: ExternalContact[] = []; const ids = new Set<string>(); let droppedNoName = 0, duplicatesInFile = 0;
  const cell = (r: string[], f: Field) => (m[f] === undefined ? "" : (r[m[f]!] ?? ""));
  rows.forEach((r, i) => {
    const name = safeText(m.name !== undefined ? cell(r, "name") : [cell(r, "firstName"), cell(r, "lastName")].filter((x) => x.trim()).join(" "), 300);
    if (!name) { droppedNoName++; return; }
    // an email is never rewritten: one that starts like a formula is treated as unusable instead of being changed into someone else's address
    const rawEmail = clean(cell(r, "email")).trim().toLowerCase().slice(0, 320);
    const email = rawEmail && !/^[=+\-@]/.test(rawEmail) ? rawEmail : undefined;
    const yrs = parseFloat(cell(r, "experienceYears"));
    const skills = cell(r, "skills").split(/[,;|]/).map((s) => safeText(s, 60)).filter((s): s is string => !!s).slice(0, 50);
    const externalId = email && email.length <= 100 && email.includes("@") ? email : `row-${i + 2}`; // +2: the header is row 1 (blank lines are not counted)
    if (ids.has(externalId)) { duplicatesInFile++; return; } // the first row with an email wins
    ids.add(externalId);
    out.push({
      externalId,
      name, email, phone: safeText(cell(r, "phone"), 60, true), location: safeText(cell(r, "location"), 200),
      skills: skills.length ? skills : undefined,
      experienceYears: Number.isFinite(yrs) && yrs >= 0 && yrs <= 80 ? Math.round(yrs) : undefined,
      expectedSalary: safeText(cell(r, "expectedSalary"), 100),
    });
  });
  return { contacts: out, droppedNoName, duplicatesInFile };
}
