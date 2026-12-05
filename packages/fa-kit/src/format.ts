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
