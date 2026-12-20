import { z, type ZodError } from "zod";

/** Characters that have no business in a person's or workspace's name: control characters, angle brackets, quotes-breakers and invisible/bidi marks.
 *  The joiners U+200C and U+200D stay allowed: Persian, Indic and emoji names need them. */
const FORBIDDEN = /[\u0000-\u001f\u007f<>\u200b\u200e\u200f\u202a-\u202e\u2060-\u2069\ufeff]/;

export const NAME_EMPTY = "Please enter a name.";
export const NAME_SYMBOLS = "Names can't contain line breaks, < > or hidden characters. Use letters, numbers and common punctuation.";
export const NAME_LINKS = "Names can't contain web addresses.";
const nameTooLong = (max: number) => `Use ${max} characters or fewer.`;
const OUR_MESSAGE = /^(Please enter a name\.|Names can't contain |Use \d+ characters or fewer\.)/;

/**
 * A display name (person or workspace). Names end up in emails sent from the company's own mailbox,
 * so line breaks, links-in-disguise and invisible text are refused rather than passed along.
 * Runs of spaces are collapsed; the result is what gets stored. Every refusal says what to change.
 */
export function displayName(max = 200) {
  return z.string()
    .transform((s) => s.replace(/\s+/g, " ").trim())
    .pipe(z.string().min(1, NAME_EMPTY).max(max, nameTooLong(max))
      .refine((s) => !FORBIDDEN.test(s), NAME_SYMBOLS)
      .refine((s) => !/https?:\/\/|\bwww\./i.test(s), NAME_LINKS));
}

/** The first name-related complaint in a failed parse, in words a person can act on (or undefined if the problem is elsewhere). */
export function nameProblem(error: ZodError): string | undefined {
  return error.issues.find((i) => OUR_MESSAGE.test(i.message))?.message;
}
