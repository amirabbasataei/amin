// No look-alike characters (0/O, 1/l/I) so the one-time password can be read out or typed without mistakes.
const ALPHABET = "abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789";

/**
 * A random one-time password for a new staff member, from the browser's CSPRNG. It is shown on screen for
 * the creator to hand over and is sent to the API once; the member must replace it at first sign-in.
 * 16 characters from 55 symbols is about 92 bits.
 */
export function generatePassword(length = 16): string {
  // Rejection sampling: no modulo bias.
  const limit = 256 - (256 % ALPHABET.length);
  let out = "";
  while (out.length < length) {
    const bytes = crypto.getRandomValues(new Uint8Array(length * 2));
    for (const b of bytes) {
      if (b < limit && out.length < length) out += ALPHABET.charAt(b % ALPHABET.length);
    }
  }
  return out;
}
