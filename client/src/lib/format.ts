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
export const faDigits = (s: string | number) => String(s).replace(/\d/g, (d) => "۰۱۲۳۴۵۶۷۸۹"[+d]);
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

export const daysUntil = (iso: string) =>
  Math.max(0, Math.ceil((new Date(iso).getTime() - Date.now()) / 864e5));

export const pocketColor = (type: string, product: string) =>
  type === "goal"
    ? "var(--color-goal)"
    : (
        {
          kif: "var(--color-lapis-deep)",
          amian: "var(--color-amian)",
          qatreh: "var(--color-qatreh)",
          gold: "var(--color-gold)",
        } as Record<string, string>
      )[product];

/** رنگ‌های جیب: هر دو سر طیف با متن سفید خوانا هستند */
export const POCKET_COLORS: Record<string, { from: string; to: string; name: string }> = {
  lapis: { from: "#10247f", to: "#2f4bd0", name: "آبی ایرانی" },
  firoozeh: { from: "#0a6f7a", to: "#0e8a96", name: "فیروزه‌ای" },
  anar: { from: "#8c1738", to: "#c92f5a", name: "اناری" },
  saffron: { from: "#8f5200", to: "#b87408", name: "زعفرانی" },
  plum: { from: "#3d1f73", to: "#6a43b5", name: "بادمجانی" },
  kariman: { from: "#0b3f4f", to: "#0e7490", name: "کریمان" },
  slate: { from: "#1f2a44", to: "#46557a", name: "سربی" },
  pistachio: { from: "#1f5c3b", to: "#378a5b", name: "پسته‌ای" },
};
