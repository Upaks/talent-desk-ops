import { describe, expect, it } from "vitest";
import { availabilitySchema, generateSlots, zonedToUtc } from "../../server/v2/availability";

const base = { daysOfWeek: [1, 2, 3, 4, 5], startTime: "09:00", endTime: "11:00", timeZone: "UTC", slotDuration: 30 as const };
const now = new Date("2030-01-01T00:00:00Z"); // a Tuesday

describe("availability", () => {
  it("validates input", () => {
    expect(availabilitySchema.safeParse(base).success).toBe(true);
    expect(availabilitySchema.safeParse({ ...base, timeZone: "Mars/Base" }).success).toBe(false);
    expect(availabilitySchema.safeParse({ ...base, startTime: "12:00" }).success).toBe(false);
    expect(availabilitySchema.safeParse({ ...base, slotDuration: 20 }).success).toBe(false);
    expect(availabilitySchema.safeParse({ ...base, daysOfWeek: [] }).success).toBe(false);
    expect(availabilitySchema.safeParse({ ...base, extra: 1 }).success).toBe(false);
  });
  it("lists working-hour slots, skipping weekends and busy time", () => {
    const from = new Date("2030-01-04T00:00:00Z"), to = new Date("2030-01-07T00:00:00Z"); // Fri..Sun
    const s = generateSlots(from, to, base, [], now);
    expect(s.map((x) => x.start.toISOString())).toEqual(["2030-01-04T09:00:00.000Z", "2030-01-04T09:30:00.000Z", "2030-01-04T10:00:00.000Z", "2030-01-04T10:30:00.000Z"]);
    const busy = [{ start: new Date("2030-01-04T09:15:00Z"), end: new Date("2030-01-04T09:45:00Z") }];
    expect(generateSlots(from, to, base, busy, now).map((x) => x.start.toISOString())).toEqual(["2030-01-04T10:00:00.000Z", "2030-01-04T10:30:00.000Z"]);
  });
  it("respects the time zone and daylight saving", () => {
    const ny = { ...base, timeZone: "America/New_York" };
    // winter: 09:00 EST = 14:00Z; summer: 09:00 EDT = 13:00Z
    expect(generateSlots(new Date("2030-01-04T00:00:00Z"), new Date("2030-01-05T00:00:00Z"), ny, [], now)[0].start.toISOString()).toBe("2030-01-04T14:00:00.000Z");
    expect(generateSlots(new Date("2030-07-02T00:00:00Z"), new Date("2030-07-03T00:00:00Z"), ny, [], new Date("2030-06-20T00:00:00Z"))[0].start.toISOString()).toBe("2030-07-02T13:00:00.000Z");
    // a zone ahead of UTC: Sydney Monday morning is still Sunday in UTC
    const syd = { ...base, timeZone: "Australia/Sydney", daysOfWeek: [1] };
    const s = generateSlots(new Date("2030-01-06T00:00:00Z"), new Date("2030-01-08T00:00:00Z"), syd, [], now);
    expect(s[0].start.toISOString()).toBe("2030-01-06T22:00:00.000Z"); // 09:00 Mon AEDT
  });
  it("never offers the past, the next hour, or more than 60 days out", () => {
    const n = new Date("2030-01-07T09:10:00Z"); // Monday
    const s = generateSlots(new Date("2030-01-07T00:00:00Z"), new Date("2030-01-08T00:00:00Z"), { ...base, endTime: "12:00" }, [], n);
    expect(s.map((x) => x.start.toISOString())[0]).toBe("2030-01-07T10:30:00.000Z"); // 10:10 is the earliest allowed; 10:00 would start too soon
    expect(generateSlots(new Date("2030-06-01T00:00:00Z"), new Date("2030-06-30T00:00:00Z"), base, [], n)).toEqual([]);
  });
  it("skips wall times that do not exist (spring-forward gap)", () => {
    expect(zonedToUtc(2030, 3, 10, 2, 30, "America/New_York")).toBeNull();
    expect(zonedToUtc(2030, 3, 10, 3, 30, "America/New_York")).not.toBeNull();
  });
  it("handles half-hour zones and returns slots sorted without repeats", () => {
    const kol = { ...base, timeZone: "Asia/Kolkata" }; // UTC+5:30
    const s = generateSlots(new Date("2030-01-04T00:00:00Z"), new Date("2030-01-05T12:00:00Z"), kol, [], now);
    expect(s[0].start.toISOString()).toBe("2030-01-04T03:30:00.000Z");
    const t = s.map((x) => x.start.getTime());
    expect(t).toEqual([...t].sort((a, b) => a - b));
    expect(new Set(t).size).toBe(t.length);
    expect(t.every((x) => x % 900_000 === 0)).toBe(true);
  });
  it("accepts Sunday as 7 and rejects odd minutes", () => {
    expect(availabilitySchema.parse({ ...base, daysOfWeek: [7, 1] }).daysOfWeek).toEqual([0, 1]);
    expect(availabilitySchema.safeParse({ ...base, startTime: "09:10" }).success).toBe(false);
  });
});
