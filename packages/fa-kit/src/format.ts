/**
 * Persian display formatting shared by `client/` and `admin/`. Pure functions only: no React,
 * no state, no business rules. Money arrives from the server; this only renders it.
 */
const n0 = new Intl.NumberFormat("fa-IR");
const dateF = new Intl.DateTimeFormat("fa-IR-u-ca-persian", {
  year: "numeric",
  month: "long",
  day: "numeric",
});
const timeF = new Intl.DateTimeFormat("fa-IR", { hour: "2-digit", minute: "2-digit" });

export const fa = (n: number, maxDecimals = 0) =>
  new Intl.NumberFormat("fa-IR", { maximumFractionDigits: maxDecimals }).format(n);
export const rial = (n: number) => `${n0.format(Math.round(n))} ریال`;
export const faDigits = (s: string | number) =>
  String(s).replace(/\d/g, (d) => "۰۱۲۳۴۵۶۷۸۹"[+d] ?? d);
export const date = (iso: string) => dateF.format(new Date(iso));
export const time = (iso: string) => timeF.format(new Date(iso));
export const dateTime = (iso: string) => `${date(iso)}، ساعت ${time(iso)}`;

/** ورودی عددی با ارقام فارسی، عربی یا لاتین */
export function parseAmount(s: string): number {
  const en = s
    .replace(/[۰-۹]/g, (d) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(d)))
    .replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)))
    .replace(/٫/g, ".")
    .replace(/[^0-9.]/g, "");
  const v = Number(en);
  return Number.isFinite(v) ? v : 0;
}

/** راهنمای خوانا: مبلغ ریالی به تومان */
export function tomanHint(r: number): string {
  const t = r / 10;
  if (t >= 1e9) return `${fa(t / 1e9, 2)} میلیارد تومان`;
  if (t >= 1e6) return `${fa(t / 1e6, 2)} میلیون تومان`;
  if (t >= 1e3) return `${fa(t / 1e3, 1)} هزار تومان`;
  return `${fa(t)} تومان`;
}
