import { describe, expect, it } from "vitest";
import { availabilitySchema } from "../../server/v2/availability";

const base = { daysOfWeek: [1, 2], startTime: "09:00", endTime: "17:00", timeZone: "UTC", slotDuration: 30 };
const ok = (meetingLink: unknown) => availabilitySchema.safeParse({ ...base, meetingLink }).success;

describe("availability meetingLink", () => {
  it("is optional", () => { expect(availabilitySchema.safeParse(base).success).toBe(true); expect(ok(null)).toBe(true); expect(ok(undefined)).toBe(true); });
  it("accepts an https link", () => { expect(ok("https://zoom.us/j/123456789")).toBe(true); expect(ok("https://meet.google.com/abc-defg-hij")).toBe(true); });
  it("rejects other schemes, spaces, credentials, long links and empty text", () => {
    for (const v of ["http://zoom.us/j/1", "javascript:alert(1)", "ftp://x.test/a", "https://a b.test", "https://user:pw@zoom.us/j/1", "//zoom.us/j/1", "zoom.us/j/1", "", "https://x.test/" + "a".repeat(500)]) expect(ok(v)).toBe(false);
  });
});
