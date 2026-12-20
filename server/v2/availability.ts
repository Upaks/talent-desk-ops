import { z } from "zod";

/** Working hours a person offers for interviews. Stored in the integration's (non-secret) config under "availability". */
export const availabilitySchema = z.object({
  // 0 = Sunday ... 6 = Saturday; 7 is accepted as Sunday too (the old screens counted Sunday as 7)
  daysOfWeek: z.array(z.number().int().min(0).max(7)).min(1).max(7).transform((d) => Array.from(new Set(d.map((x) => (x === 7 ? 0 : x)))).sort()),
  // quarter hours only: the database books on a 15-minute grid
  startTime: z.string().regex(/^([01]\d|2[0-3]):(00|15|30|45)$/),
  endTime: z.string().regex(/^([01]\d|2[0-3]):(00|15|30|45)$/),
  timeZone: z.string().max(64).refine((tz) => { try { new Intl.DateTimeFormat("en", { timeZone: tz }); return true; } catch { return false; } }, "Unknown time zone"),
  slotDuration: z.union([z.literal(15), z.literal(30), z.literal(45), z.literal(60), z.literal(90), z.literal(120)]),
  // Optional fixed link (Zoom, Teams, a Meet room ...) given to every candidate. Empty means: create a Google Meet link for each booking.
  meetingLink: z.string().trim().max(480).regex(/^https:\/\/[^\s<>"\\\x00-\x1f\x7f]+$/i, "Use a full https:// link")
    .refine((v) => { try { const u = new URL(v); return !u.username && !u.password; } catch { return false; } }, "Use a full https:// link without a user name or password").nullable().optional(),
}).strict().refine((a) => a.startTime < a.endTime, "End must be after start");
export type Availability = z.infer<typeof availabilitySchema>;

export const DEFAULT_AVAILABILITY: Availability = { daysOfWeek: [1, 2, 3, 4, 5], startTime: "09:00", endTime: "17:00", timeZone: "UTC", slotDuration: 30 };

export interface Interval { start: Date; end: Date }
export const MIN_LEAD_MS = 60 * 60 * 1000;      // nothing sooner than one hour from now
export const MAX_AHEAD_MS = 60 * 24 * 3600_000; // nothing further than 60 days out (same limits as app.book_slot)

function offsetMs(utcMs: number, timeZone: string): number {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" })
    .formatToParts(new Date(utcMs)).map((x) => [x.type, x.value]));
  return Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second) - Math.floor(utcMs / 1000) * 1000;
}
/** Wall-clock time in a zone to a UTC instant; null when that wall time does not exist (spring-forward gap). */
export function zonedToUtc(y: number, mo: number, d: number, h: number, mi: number, timeZone: string): number | null {
  const wall = Date.UTC(y, mo - 1, d, h, mi);
  let guess = wall - offsetMs(wall, timeZone);
  guess = wall - offsetMs(guess, timeZone);
  return offsetMs(guess, timeZone) + guess === wall ? guess : null;
}
const localDate = (ms: number, timeZone: string) => {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date(ms)).map((x) => [x.type, x.value]));
  return { y: +p.year, m: +p.month, d: +p.day };
};

/** Free slots in [from, to): working hours minus busy intervals, never sooner than an hour from now. */
export function generateSlots(from: Date, to: Date, a: Availability, busy: Interval[], now = new Date()): Interval[] {
  const lo = Math.max(from.getTime(), now.getTime() + MIN_LEAD_MS);
  const hi = Math.min(to.getTime(), now.getTime() + MAX_AHEAD_MS);
  if (!(hi > lo)) return [];
  const [sh, sm] = a.startTime.split(":").map(Number), [eh, em] = a.endTime.split(":").map(Number);
  const dur = a.slotDuration * 60_000;
  const out: Interval[] = [];
  // walk local calendar days (start one day early: the zone may be ahead of UTC)
  for (let day = lo - 86_400_000; day <= hi + 86_400_000; day += 86_400_000) {
    const { y, m, d } = localDate(day, a.timeZone);
    const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
    if (!a.daysOfWeek.includes(dow)) continue;
    const open = zonedToUtc(y, m, d, sh, sm, a.timeZone), close = zonedToUtc(y, m, d, eh, em, a.timeZone);
    if (open === null || close === null) continue;
    for (let t = open; t + dur <= close; t += dur) {
      if (t < lo || t + dur > hi) continue;
      if (busy.some((b) => b.start.getTime() < t + dur && b.end.getTime() > t)) continue;
      out.push({ start: new Date(t), end: new Date(t + dur) });
    }
  }
  // the day loop can see one local day twice: sort and drop repeats
  out.sort((x, y) => x.start.getTime() - y.start.getTime());
  return out.filter((s, i) => i === 0 || s.start.getTime() !== out[i - 1].start.getTime());
}
