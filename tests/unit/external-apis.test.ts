import { describe, expect, it } from "vitest";
import { normalizeAirtable, normalizeGhl } from "../../server/integrations/external-apis";
import { extractJson, matchSchema, parsedResumeSchema } from "../../server/ai/resume-ai";
import { slackSafe, slackText } from "../../server/integrations/slack";

describe("normalisers", () => {
  it("airtable: default and custom field names, case-insensitive, junk dropped", () => {
    const rows = [
      { id: "rec1", fields: { name: "Ann", EMAIL: "ann@x.com", Skills: "a, b;c", "Experience Years": "7", Phone: 555 } },
      { id: "rec2", fields: { Email: "no-name@x.com" } },
      { fields: { Name: "No id" } },
      { id: "rec3", fields: { Full: "Custom", Mail: "c@x.com", "Experience Years": "999" } },
    ];
    const out = normalizeAirtable(rows, {});
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ externalId: "rec1", name: "Ann", email: "ann@x.com", skills: ["a", "b", "c"], experienceYears: 7, phone: "555" });
    const custom = normalizeAirtable(rows, { name: "Full", email: "Mail" });
    expect(custom.find((c) => c.externalId === "rec3")).toMatchObject({ name: "Custom", email: "c@x.com", experienceYears: undefined });
  });
  it("ghl: name from contactName or first+last", () => {
    expect(normalizeGhl([{ id: "g1", contactName: "A B", email: "a@b.com" }, { id: "g2", firstName: "C", lastName: "D" }, { id: "g3" }, { contactName: "x" }]).map((c) => c.name)).toEqual(["A B", "C D"]);
  });
});

describe("AI output handling", () => {
  it("extracts the first JSON object from wrapped text", () => {
    expect(extractJson('Sure! ```json\n{"a":{"b":"}"},"c":1}\n``` hope that helps {"x":1}')).toEqual({ a: { b: "}" }, c: 1 });
    expect(() => extractJson("no json here")).toThrow();
    expect(() => extractJson('{"unterminated": ')).toThrow();
  });
  it("validates and bounds what the model says; unknown keys are dropped", () => {
    const p = parsedResumeSchema.parse({ name: "N", skills: Array.from({ length: 80 }, (_, i) => `s${i}`), experienceYears: "6.6", status: "hired", evil: { x: 1 } });
    expect(p.skills).toHaveLength(50);
    expect(p.experienceYears).toBe(7);
    expect(Object.keys(p)).not.toContain("status");
    expect(matchSchema.parse({ score: "88.6" }).score).toBe(89);
    expect(() => matchSchema.parse({ score: 300 })).toThrow();
    expect(() => matchSchema.parse({ explanation: "x" })).toThrow();
  });
});

describe("text hygiene", () => {
  it("strips NUL and control characters from outside text and AI output", () => {
    expect(normalizeGhl([{ id: "g", contactName: "Bad\u0000Name\u0007", email: "a@b.com" }])[0].name).toBe("BadName");
    expect(parsedResumeSchema.parse({ skills: ["a\u0000b"], summary: "x\u0000y" })).toMatchObject({ skills: ["ab"], summary: "xy" });
  });
});

describe("slack text", () => {
  it("neutralises control characters from applicant-controlled text", () => {
    expect(slackSafe("<!channel> & <https://evil|click>")).toBe("&lt;!channel&gt; &amp; &lt;https://evil|click&gt;");
    expect(slackText("new_application", { candidate: "<!everyone>", job: "Dev\nops" })).toBe("New application: &lt;!everyone&gt; for Dev ops");
  });
});
