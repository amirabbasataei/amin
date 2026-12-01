/**
 * Display of money that arrives from the server as a decimal string of integer minor units
 * (for example rial has 0 decimals, USD 2, BTC 8). Only `bigint`/strings are used: never a float.
 * This formats; it never computes fees, rates or balances.
 */
const FA_DIGITS = "۰۱۲۳۴۵۶۷۸۹";
const THOUSANDS = "٬"; // U+066C
const DECIMAL = "٫"; // U+066B
const MINUS = "−";

export const PLACEHOLDER = "—";

export interface FormatAmountOptions {
  /** Drop trailing zeros of the fraction (`1.50` becomes `1.5`, `2.00` becomes `2`). Default true. */
  trimZeros?: boolean;
  /** Show an explicit `+` for positive amounts (statements). Default false. */
  showPlus?: boolean;
}

function toFaDigits(s: string): string {
  return s.replace(/\d/g, (d) => FA_DIGITS.charAt(Number(d)));
}

/**
 * `formatAmount("123456789", 0)` -> `۱۲۳٬۴۵۶٬۷۸۹`; `formatAmount("150", 2)` -> `۱٫۵`.
 * Anything that is not an integer decimal string (or a bad `decimals`) renders as `—`, so a bad payload
 * never shows a wrong number.
 */
export function formatAmount(
  minor: string,
  decimals = 0,
  { trimZeros = true, showPlus = false }: FormatAmountOptions = {},
): string {
  if (!/^-?\d+$/.test(minor) || !Number.isInteger(decimals) || decimals < 0 || decimals > 30) {
    return PLACEHOLDER;
  }
  const negative = minor.startsWith("-");
  const digits = (negative ? minor.slice(1) : minor).replace(/^0+(?=\d)/, "");
  const padded = digits.padStart(decimals + 1, "0");
  const whole = padded.slice(0, padded.length - decimals);
  let fraction = padded.slice(padded.length - decimals);
  if (trimZeros) fraction = fraction.replace(/0+$/, "");

  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, THOUSANDS);
  const body = toFaDigits(fraction ? `${grouped}${DECIMAL}${fraction}` : grouped);
  const isZero = /^0+$/.test(digits);
  if (negative && !isZero) return `${MINUS}${body}`;
  if (showPlus && !isZero) return `+${body}`;
  return body;
}
