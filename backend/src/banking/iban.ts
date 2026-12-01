import { toAsciiDigits } from "../identity/phone";
import { BANK_NAMES } from "./banks";

/** `IR` + two check digits + a 22-digit BBAN (3-digit bank code first). */
const SHAPE = /^IR\d{24}$/;

/** Removes spaces, dashes and bidi marks, accepts Persian digits, upper-cases. Does not validate. */
export function normalizeIban(input: string): string {
  return toAsciiDigits(input)
    .replace(/[\s\-‌‎‏]/g, "")
    .toUpperCase();
}

/** ISO 13616 mod-97 over the rearranged string; letters count as 10..35 (I = 18, R = 27). */
function mod97(text: string): number {
  let remainder = 0;
  for (const ch of text) {
    const code = ch >= "0" && ch <= "9" ? ch : String(ch.charCodeAt(0) - 55);
    for (const d of code) remainder = (remainder * 10 + Number(d)) % 97;
  }
  return remainder;
}

export type IbanProblem = "shape" | "checksum" | "bank";

export interface IbanCheck {
  ok: boolean;
  iban: string;
  /** Why it is refused (`shape`, `checksum` or an unknown `bank`). */
  problem?: IbanProblem;
  bankCode?: string;
  bankName?: string;
}

export function checkIban(input: string): IbanCheck {
  const iban = normalizeIban(input);
  if (!SHAPE.test(iban)) return { ok: false, iban, problem: "shape" };
  if (mod97(iban.slice(4) + iban.slice(0, 4)) !== 1)
    return { ok: false, iban, problem: "checksum" };
  const bankCode = iban.slice(4, 7);
  const bankName = BANK_NAMES[bankCode];
  if (!bankName) return { ok: false, iban, problem: "bank", bankCode };
  return { ok: true, iban, bankCode, bankName };
}

/** Builds a valid IBAN from the 22-digit BBAN by computing its check digits. For tests and fixtures. */
export function ibanFromBban(bban: string): string {
  if (!/^\d{22}$/.test(bban)) throw new Error("a BBAN is 22 digits");
  const check = 98 - mod97(`${bban}IR00`);
  return `IR${String(check).padStart(2, "0")}${bban}`;
}

/** `IR12 **** **** **** **** 3456`: the customer recognises it; nobody else can use it. */
export function maskIban(iban: string): string {
  return `${iban.slice(0, 4)}${"*".repeat(Math.max(0, iban.length - 8))}${iban.slice(-4)}`;
}
