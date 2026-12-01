import { toAsciiDigits } from "../identity/phone";

/** Digits as typed (Persian or Arabic digits, spaces and dashes allowed) -> ten ASCII digits, or null. */
export function normalizeNationalId(input: string): string | null {
  const digits = toAsciiDigits(input).replace(/[\s-]/g, "");
  return /^\d{10}$/.test(digits) ? digits : null;
}

/**
 * The checksum of the Iranian national ID (کد ملی): ten digits, not all the same, and the last digit
 * is a check digit over the first nine weighted 10..2.
 */
export function isValidNationalId(id: string): boolean {
  if (!/^\d{10}$/.test(id)) return false;
  if (/^(\d)\1{9}$/.test(id)) return false;
  let sum = 0;
  for (let i = 0; i < 9; i++) sum += Number(id[i]) * (10 - i);
  const r = sum % 11;
  const check = Number(id[9]);
  return r < 2 ? check === r : check === 11 - r;
}

/** `******1234`: enough for the customer to recognise it, never enough to use it. */
export function maskNationalId(id: string): string {
  return `${"*".repeat(Math.max(0, id.length - 4))}${id.slice(-4)}`;
}

/** Computes the valid tenth digit for nine digits (used by tests and the fake provider's examples). */
export function nationalIdCheckDigit(nine: string): number {
  let sum = 0;
  for (let i = 0; i < 9; i++) sum += Number(nine[i]) * (10 - i);
  const r = sum % 11;
  return r < 2 ? r : 11 - r;
}
