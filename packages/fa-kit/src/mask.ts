/**
 * Masking for personal data shown by default in the admin panel. The real value must never reach
 * the browser unless the staff member holds a revealing permission (the server decides and audits that);
 * these helpers are for values the server already sent in a shorter form, or for display of identifiers
 * that are safe to show partially.
 */
const FA_DIGITS = "۰۱۲۳۴۵۶۷۸۹";
const DOT = "•";

const faDigitsOf = (s: string) => s.replace(/\d/g, (d) => FA_DIGITS.charAt(Number(d)));
const latinDigitsOf = (s: string) =>
  s
    .replace(/[۰-۹]/g, (d) => String(FA_DIGITS.indexOf(d)))
    .replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)));

/** `+989121234567` or `09121234567` -> `۰۹۱۲•••۴۵۶۷`. Anything else is fully masked. */
export function maskPhone(phone: string): string {
  const compact = latinDigitsOf(phone).replace(/[\s()-]/g, "");
  const local = compact.startsWith("+98")
    ? `0${compact.slice(3)}`
    : compact.startsWith("0098")
      ? `0${compact.slice(4)}`
      : compact;
  if (!/^09\d{9}$/.test(local)) return DOT.repeat(8);
  return faDigitsOf(`${local.slice(0, 4)}${DOT.repeat(3)}${local.slice(7)}`);
}

/** `IR120170000000123456789012` -> `IR•• •••• … ۸۹۰۱۲` (country code and the last five digits). */
export function maskIban(iban: string): string {
  const compact = latinDigitsOf(iban).replace(/\s/g, "").toUpperCase();
  if (!/^IR\d{24}$/.test(compact)) return `IR${DOT.repeat(2)} ${DOT.repeat(4)} …`;
  return `IR${DOT.repeat(2)} ${DOT.repeat(4)} … ${faDigitsOf(compact.slice(-5))}`;
}

/** `0012345678` -> `۰۰۱••••۶۷۸` (first three and last three). */
export function maskNationalId(id: string): string {
  const compact = latinDigitsOf(id).replace(/\s/g, "");
  if (!/^\d{10}$/.test(compact)) return DOT.repeat(10);
  return faDigitsOf(`${compact.slice(0, 3)}${DOT.repeat(4)}${compact.slice(7)}`);
}

/** `ali.rezaei@example.org` -> `a•••@example.org`; a login that is not an e-mail keeps two characters. */
export function maskLogin(login: string): string {
  const at = login.lastIndexOf("@");
  if (at > 0) return `${login.slice(0, 1)}${DOT.repeat(3)}${login.slice(at)}`;
  return `${login.slice(0, 2)}${DOT.repeat(3)}`;
}
