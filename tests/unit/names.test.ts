import { describe, it, expect } from "vitest";
import { displayName } from "../../server/security/names";

describe("displayName", () => {
  const p = displayName(50);
  it("collapses spaces and trims", () => { expect(p.parse("  Ada   Lovelace ")).toBe("Ada Lovelace"); });
  it("turns line breaks into one space", () => { expect(p.parse("Alice\n\nBob")).toBe("Alice Bob"); });
  it("refuses angle brackets, control and invisible characters", () => {
    for (const bad of ["<b>Al</b>", "Al\u0000", "Al\u202eevil", "Al\u200bice"]) expect(p.safeParse(bad).success, bad).toBe(false);
  });
  it("refuses web addresses", () => {
    expect(p.safeParse("Click https://evil.example").success).toBe(false);
    expect(p.safeParse("see www.evil.example").success).toBe(false);
  });
  it("enforces length and not-empty", () => {
    expect(p.safeParse("").success).toBe(false);
    expect(p.safeParse("   ").success).toBe(false);
    expect(p.safeParse("x".repeat(51)).success).toBe(false);
  });
  it("keeps normal names", () => { expect(p.parse("Zoë O'Brien-Smith Jr.")).toBe("Zoë O'Brien-Smith Jr."); });
});

describe("displayName edge cases", () => {
  const p = displayName(50);
  it("allows joiners used in real names and emoji", () => {
    expect(p.safeParse("می\u200cخواهم").success).toBe(true);
    expect(p.safeParse("Sam 👩\u200d💻").success).toBe(true);
  });
  it("does not treat 'www.' inside a word as a web address", () => { expect(p.safeParse("Awww.Bob").success).toBe(true); });
});

import { z } from "zod";
import { nameProblem, NAME_EMPTY, NAME_LINKS, NAME_SYMBOLS } from "../../server/security/names";

describe("name refusals say what to change", () => {
  const schema = z.object({ fullName: displayName(60), other: z.string().min(3) });
  const say = (v: unknown) => { const r = schema.safeParse(v); return r.success ? "ok" : nameProblem(r.error); };
  it("explains each kind of refusal", () => {
    expect(say({ fullName: "", other: "abc" })).toBe(NAME_EMPTY);
    expect(say({ fullName: "Ada https://x.example", other: "abc" })).toBe(NAME_LINKS);
    expect(say({ fullName: "Ada <b>", other: "abc" })).toBe(NAME_SYMBOLS);
    expect(say({ fullName: "A".repeat(61), other: "abc" })).toBe("Use 60 characters or fewer.");
  });
  it("stays silent when the problem is another field", () => {
    expect(say({ fullName: "Ada", other: "x" })).toBeUndefined();
    expect(say({ fullName: "Ada", other: "abc" })).toBe("ok");
  });
});
