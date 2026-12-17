/**
 * Company key — how the portal recognises "the same company" for shared
 * notes and for linking contacts to pipeline deals.
 *
 * See docs/SPECS_COMPANY_NOTES_AND_DEAL_LINK.md §1.2.
 *
 * The rule:
 *   1. lowercase; "&" becomes "and"; full stops removed ("L.L.C." -> "llc")
 *   2. drop a leading "the"
 *   3. drop trailing legal words, repeatedly (inc, llc, corp, ...)
 *   4. keep letters and digits only
 *
 * Meaningful words (Group, Partners, Properties, Capital, Organization) are
 * deliberately NOT dropped. "Michaels" and "Michaels Organization" stay
 * different companies: guessing that they are the same would put one
 * company's notes on another, which is worse than a split a person can fix
 * with "Move notes".
 */

/** Lowercase and strip everything except a-z and 0-9. */
export function normKeyPart(value: string | null | undefined): string {
  return (value ?? "").toLowerCase().replace(/[^a-z0-9]+/g, "");
}

const LEGAL_SUFFIXES = new Set([
  "inc",
  "incorporated",
  "llc",
  "lp",
  "llp",
  "ltd",
  "limited",
  "corp",
  "corporation",
  "co",
  "company",
  "plc",
  "pllc"
]);

/**
 * Values that mean "nothing here". Without this list every contact filed
 * under "Individual" (PHL uses exactly that for contacts with no company)
 * would share one set of notes and match every deal whose seller is
 * "Individual".
 */
const PLACEHOLDERS = new Set(
  [
    "individual",
    "individuals",
    "no value",
    "none",
    "n/a",
    "na",
    "tbd",
    "tba",
    "unknown",
    "private",
    "private owner",
    "private seller",
    "private buyer",
    "confidential",
    "undisclosed",
    "owner",
    "seller",
    "buyer",
    "various",
    "multiple",
    "other",
    "self",
    "self employed"
  ].map((s) => normKeyPart(s))
);

const MIN_LENGTH = 3;

/** True for blanks, placeholders and values too short to identify anything. */
export function isPlaceholder(value: string | null | undefined): boolean {
  const n = normKeyPart(value);
  return n.length < MIN_LENGTH || PLACEHOLDERS.has(n);
}

/**
 * Normalised form of a person name, listing or address usable for exact
 * matching, or null when it carries no identity.
 */
export function matchable(value: string | null | undefined): string | null {
  return isPlaceholder(value) ? null : normKeyPart(value);
}

/** Key for a company name, or null when the value is not a real company. */
export function companyKey(name: string | null | undefined): string | null {
  if (isPlaceholder(name)) return null;
  const tokens = (name ?? "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/\./g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .split(" ")
    .filter(Boolean);
  if (tokens.length > 1 && tokens[0] === "the") tokens.shift();
  while (tokens.length > 1 && LEGAL_SUFFIXES.has(tokens[tokens.length - 1])) tokens.pop();
  const key = tokens.join("");
  if (key.length < MIN_LENGTH || PLACEHOLDERS.has(key)) return null;
  return key;
}

/**
 * Key used to put contacts on the same company card on the Contacts page.
 *
 * The same rule as notes (`companyKey`), so one card is exactly one company
 * and its notes, count and linked deals all belong to it. Values that are not
 * real companies ("Individual", blanks) still group by their literal text, so
 * a search for "Individual" keeps showing those contacts together, but they
 * never share a key with a real company and cannot carry notes.
 */
export function companyGroupKey(name: string | null | undefined): string {
  return companyKey(name) ?? `raw:${normKeyPart(name)}`;
}
