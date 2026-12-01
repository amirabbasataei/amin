import { randomBytes } from "node:crypto";

/**
 * Customer-visible transaction references: `KF-` plus ten characters from Crockford's base 32 alphabet
 * (no I, L, O or U), so a reference can be read out over the phone without ambiguity. 32 symbols divide 256
 * evenly, so masking a random byte gives a uniform symbol with no modulo bias: 50 bits of entropy, enough
 * that references cannot be guessed or enumerated (the database still enforces uniqueness).
 */
const ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
const BODY_LENGTH = 10;

/** Matches exactly what `generateTxRef` produces and what the database CHECK accepts. */
export const TX_REF_PATTERN = /^KF-[0-9A-HJKMNP-TV-Z]{10}$/;

export function generateTxRef(): string {
  const bytes = randomBytes(BODY_LENGTH);
  let body = "";
  for (const b of bytes) body += ALPHABET[b & 31];
  return `KF-${body}`;
}

/**
 * Reads a reference the way a person types it: any case, with or without the dash or spaces (the `KF`
 * prefix is required), and the
 * lookalikes mapped as in Crockford's spec (O is 0; I and L are 1). Returns null when it cannot be a ref.
 */
export function normalizeTxRef(input: string): string | null {
  const compact = input.toUpperCase().replace(/[\s-]/g, "");
  if (!compact.startsWith("KF")) return null;
  const fixed = compact.slice(2).replace(/O/g, "0").replace(/[IL]/g, "1");
  const ref = `KF-${fixed}`;
  return TX_REF_PATTERN.test(ref) ? ref : null;
}
