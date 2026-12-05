/**
 * CSV helpers. Every field is quoted, quotes are doubled, and values that a spreadsheet could
 * interpret as a formula (leading = + - @ tab or CR) are prefixed with an apostrophe.
 * A plain decimal number (amounts arrive as strings, e.g. "-50000") cannot be a formula and is kept as is.
 */
const FORMULA = /^[=+\-@\t\r]/;
const PLAIN_NUMBER = /^-?\d+(\.\d+)?$/;

export function csvField(value: string | number): string {
  const text =
    typeof value === "number" || PLAIN_NUMBER.test(value) || !FORMULA.test(value)
      ? String(value)
      : `'${value}`;
  return `"${text.replace(/"/g, '""')}"`;
}

export function toCsv(head: string[], rows: (string | number)[][]): string {
  return [head, ...rows].map((r) => r.map(csvField).join(",")).join("\r\n") + "\r\n";
}
