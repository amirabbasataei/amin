/**
 * Name comparison for the bank-account owner check. Banks and registries spell the same name in
 * different ways: Arabic ي/ك for Persian ی/ک, a ZWNJ or a space inside «عبدالله», diacritics, a
 * tatweel, the order of first and last name. We compare a canonical key and nothing fuzzier: an account
 * that is not clearly the customer's own must not pass.
 */

const MAP: Record<string, string> = {
  ي: "ی",
  ى: "ی",
  ئ: "ی",
  ك: "ک",
  ہ: "ه",
  ة: "ه",
  ۀ: "ه",
  أ: "ا",
  إ: "ا",
  ٱ: "ا",
  آ: "ا",
  ؤ: "و",
};

// ZWNJ, ZWJ, bidi marks and isolates, tatweel, Arabic diacritics (064B-065F, 0670), BOM.
function isInvisible(code: number): boolean {
  return (
    code === 0x200c || // ZWNJ
    code === 0x200d || // ZWJ
    code === 0x200e ||
    code === 0x200f ||
    (code >= 0x202a && code <= 0x202e) ||
    (code >= 0x2066 && code <= 0x2069) ||
    code === 0x0640 || // tatweel
    (code >= 0x064b && code <= 0x065f) || // Arabic diacritics
    code === 0x0670 ||
    code === 0xfeff
  );
}

/** Lower-cases Latin letters, maps the Arabic variants, drops invisible marks and punctuation, collapses spaces. */
export function normalizePersianName(input: string): string {
  const mapped = [...input.normalize("NFKC").toLowerCase()]
    .filter((c) => !isInvisible(c.codePointAt(0) ?? 0))
    .map((c) => MAP[c] ?? c)
    .join("");
  return mapped
    .replace(/[^\p{L}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** The same name with every space removed, so «عبد الله» and «عبدالله» become one key. */
function key(input: string): string {
  return normalizePersianName(input).replace(/\s/g, "");
}

/**
 * True when `ownerName` (what the bank says) is the verified person: «first last» or «last first»,
 * after normalisation. A name with extra or missing words is not a match.
 */
export function ownerMatches(
  person: { firstName: string; lastName: string },
  ownerName: string,
): boolean {
  const owner = key(ownerName);
  if (owner.length === 0) return false;
  const first = key(person.firstName);
  const last = key(person.lastName);
  if (first.length === 0 || last.length === 0) return false;
  return owner === `${first}${last}` || owner === `${last}${first}`;
}
