import { toLatinDigits } from "./digits";

/**
 * Display of money that arrives from the server as a decimal string of integer minor units
 * (for example rial has 0 decimals, USD 2, BTC 8), and reading what a person types into an amount
 * field back into such a string. Only `bigint`/strings are used: never a float.
 * This formats and parses; it never computes fees, rates or balances.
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

/** The longest whole part an amount field accepts; anything longer is cut, not wrapped or rounded. */
const MAX_WHOLE_DIGITS = 30;

interface TypedAmount {
  whole: string;
  fraction: string;
  /** Whether a decimal separator was typed (only ever true when the asset has decimals). */
  separator: boolean;
}

/**
 * What the person typed, split into digits. Persian, Arabic-Indic and Latin digits and both decimal
 * separators (`.` and `٫`) are accepted; grouping marks, spaces, signs and letters are ignored. Fraction
 * digits beyond the asset's decimals are cut off, never rounded up. `null` when there is no number at all.
 */
function readTyped(text: string, decimals: number): TypedAmount | null {
  const clean = toLatinDigits(text)
    .replace(/٫/g, ".")
    .replace(/[^0-9.]/g, "");
  const [head = "", ...tail] = clean.split(".");
  const separator = decimals > 0 && tail.length > 0;
  const fraction = decimals > 0 ? tail.join("").slice(0, decimals) : "";
  if (!head && !fraction && !separator) return null;
  const whole = head.replace(/^0+(?=\d)/, "").slice(0, MAX_WHOLE_DIGITS) || "0";
  return { whole, fraction, separator };
}

/**
 * `parseAmountInput("۱٫۵", 2)` -> `"150"`: the text of an amount field as an integer string of minor units,
 * or `""` when nothing is entered. This is what crosses the API; the browser never holds money as a float.
 */
export function parseAmountInput(text: string, decimals = 0): string {
  const typed = readTyped(text, decimals);
  if (!typed) return "";
  return BigInt(typed.whole + typed.fraction.padEnd(decimals, "0")).toString(10);
}

/**
 * The text an amount field shows while it is being typed: grouped Persian digits that keep a trailing
 * decimal separator and trailing zeros (`1.50` stays `۱٫۵۰` until the field is filled from elsewhere).
 */
export function formatAmountInput(text: string, decimals = 0): string {
  const typed = readTyped(text, decimals);
  if (!typed) return "";
  const grouped = toFaDigits(typed.whole.replace(/\B(?=(\d{3})+(?!\d))/g, THOUSANDS));
  return typed.separator ? `${grouped}${DECIMAL}${toFaDigits(typed.fraction)}` : grouped;
}

/** `("150", 2)` -> `"1.5"`: Latin digits, no grouping, for exports and machine-readable files. */
export function minorToDecimalString(minor: string, decimals = 0): string {
  if (!/^-?\d+$/.test(minor) || !Number.isInteger(decimals) || decimals < 0 || decimals > 30) {
    return "";
  }
  const value = BigInt(minor);
  const digits = (value < 0n ? -value : value).toString(10).padStart(decimals + 1, "0");
  const whole = digits.slice(0, digits.length - decimals);
  const fraction = digits.slice(digits.length - decimals).replace(/0+$/, "");
  const body = fraction ? `${whole}.${fraction}` : whole;
  return value < 0n ? `-${body}` : body;
}

/**
 * A reading aid under a rial amount: `"5000000"` -> `۵۰۰ هزار تومان`. Truncated (never rounded up) to two
 * decimals of the large unit; empty for zero or for anything that is not a whole number of rial.
 */
export function formatTomanHint(rialMinor: string): string {
  if (!/^\d+$/.test(rialMinor)) return "";
  const rial = BigInt(rialMinor);
  if (rial === 0n) return "";
  // 1 toman = 10 rial; each row is (rial needed, rial per unit, decimals shown, unit name).
  const units = [
    [10_000_000_000n, 10_000_000_000n, 2, "میلیارد تومان"],
    [10_000_000n, 10_000_000n, 2, "میلیون تومان"],
    [10_000n, 10_000n, 1, "هزار تومان"],
    [0n, 10n, 1, "تومان"],
  ] as const;
  const [, per, shown, name] = units.find(([from]) => rial >= from) ?? units[3];
  const scaled = (rial * 10n ** BigInt(shown)) / per;
  return `${formatAmount(scaled.toString(10), shown)} ${name}`;
}
