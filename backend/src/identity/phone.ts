const PERSIAN_ZERO = 0x06f0;
const ARABIC_ZERO = 0x0660;

/** Persian (۰-۹) and Arabic-Indic (٠-٩) digits to ASCII; people type OTP codes and numbers on Persian keyboards. */
export function toAsciiDigits(text: string): string {
  return text.replace(/[۰-۹٠-٩]/g, (ch) => {
    const code = ch.charCodeAt(0);
    return String(code >= PERSIAN_ZERO ? code - PERSIAN_ZERO : code - ARABIC_ZERO);
  });
}

/**
 * Normalises an Iranian mobile number to E.164 (`+989121234567`), or returns null when it is not one.
 * Accepts `09121234567`, `9121234567`, `989121234567`, `+989121234567` and `00989121234567`, with
 * Persian digits, spaces, dashes and parentheses. Landlines and foreign numbers are rejected. Whether
 * the number really belongs to the person is a later concern (Shahkar, Phase 10).
 */
export function normalizeIranMobile(input: string): string | null {
  const compact = toAsciiDigits(input).replace(/[\s\-()‌‏‎]/g, "");
  const match = /^(?:\+98|0098|98|0)?(9\d{9})$/.exec(compact);
  return match ? `+98${match[1]}` : null;
}

/** `+989121234567` -> `0912***4567`, for places that show a number back to its owner. */
export function maskPhone(e164: string): string {
  const local = e164.replace(/^\+98/, "0");
  return `${local.slice(0, 4)}***${local.slice(-4)}`;
}

/** Local form (`09121234567`) that Iranian SMS gateways expect. */
export function toLocalFormat(e164: string): string {
  return e164.replace(/^\+98/, "0");
}
