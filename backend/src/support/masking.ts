/**
 * What the staff panel sees of personal data before a reveal (DEVELOPMENT_PLAN.md section 6.1). Masking
 * happens here, on the server: the full value reaches a browser only through the audited reveal endpoint.
 */
const DOTS = "•••";

/** `+989121234567` -> `0912•••4567`. */
export function maskPhoneForStaff(e164: string): string {
  const local = e164.replace(/^\+98/, "0");
  return `${local.slice(0, 4)}${DOTS}${local.slice(-4)}`;
}

/** `IR580540105180021273113007` -> `IR•• •••• … 13007`: the country code and the last five digits. */
export function maskIbanForStaff(iban: string): string {
  return `${iban.slice(0, 2)}•• •••• … ${iban.slice(-5)}`;
}

/** `0012345678` -> `••••••5678`. */
export function maskNationalIdForStaff(id: string): string {
  return `${"•".repeat(Math.max(0, id.length - 4))}${id.slice(-4)}`;
}

/**
 * Enough of a name to confirm who is on the phone: the first word and the first letter of the last one
 * (`علی رضایی` -> `علی ر•••`). A single word keeps only its first letter.
 */
export function maskNameForStaff(fullName: string | null): string | null {
  const words = (fullName ?? "").trim().split(/\s+/).filter(Boolean);
  const first = words[0];
  if (!first) return null;
  const initial = (word: string) => `${Array.from(word)[0] ?? ""}${DOTS}`;
  const last = words.length > 1 ? words[words.length - 1] : undefined;
  return last ? `${first} ${initial(last)}` : initial(first);
}

/** `09121234567`: the form staff dial and compare, once revealed. */
export function localPhone(e164: string): string {
  return e164.replace(/^\+98/, "0");
}
