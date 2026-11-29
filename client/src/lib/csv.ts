/**
 * CSV helpers. Every field is quoted, quotes are doubled, and values that a spreadsheet could
 * interpret as a formula (leading = + - @ tab or CR) are prefixed with an apostrophe.
 * Numbers produced by the app (e.g. "-50000") are passed as numbers and kept as they are.
 */
const FORMULA = /^[=+\-@\t\r]/;

export function csvField(value: string | number): string {
  const text =
    typeof value === "number" ? String(value) : FORMULA.test(value) ? `'${value}` : value;
  return `"${text.replace(/"/g, '""')}"`;
}

export function toCsv(head: string[], rows: (string | number)[][]): string {
  return [head, ...rows].map((r) => r.map(csvField).join(",")).join("\r\n") + "\r\n";
}
