import { describe, expect, it } from "vitest";
import { createOfferSchema, updateOfferSchema } from "../../server/v2/schemas";

const base = { candidateId: "11111111-1111-4111-8111-111111111111", offerType: "Full-time" };
describe("offer contract link", () => {
  it("accepts an https link", () => {
    expect(createOfferSchema.safeParse({ ...base, contractLink: "https://docs.google.com/document/d/abc/edit" }).success).toBe(true);
  });
  it("accepts no link and an explicit null", () => {
    expect(createOfferSchema.safeParse(base).success).toBe(true);
    expect(updateOfferSchema.safeParse({ contractLink: null }).success).toBe(true);
  });
  it.each(["http://example.com/x", "javascript:alert(1)", "ftp://x.y/z", "https://user:pw@example.com/x", "not a link", "https://exa mple.com", "//example.com/x"])("rejects %s", (v) => {
    expect(createOfferSchema.safeParse({ ...base, contractLink: v }).success).toBe(false);
  });
  it("rejects a link over 2000 characters", () => {
    expect(createOfferSchema.safeParse({ ...base, contractLink: "https://example.com/" + "a".repeat(2000) }).success).toBe(false);
  });
});
