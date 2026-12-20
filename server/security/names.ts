import { z } from "zod";

/** Characters that have no business in a person's or workspace's name: control characters, angle brackets, quotes-breakers and invisible/bidi marks (the joiners U+200C and U+200D stay allowed: Persian, Indic and emoji names need them). */
const FORBIDDEN = /[\u0000-\u001f\u007f<>\u200b\u200e\u200f\u202a-\u202e\u2060-\u2069\ufeff]/;

/**
 * A display name (person or workspace). Names end up in emails sent from the company's own mailbox,
 * so line breaks, links-in-disguise and invisible text are refused rather than passed along.
 * Runs of spaces are collapsed; the result is what gets stored.
 */
export function displayName(max = 200) {
  return z.string()
    .transform((s) => s.replace(/\s+/g, " ").trim())
    .pipe(z.string().min(1).max(max).refine((s) => !FORBIDDEN.test(s), "Use letters, numbers and common punctuation")
      .refine((s) => !/https?:\/\/|\bwww\./i.test(s), "Names can't contain web addresses"));
}
