/**
 * Jalali (Persian calendar) display through `Intl` (`fa-IR-u-ca-persian`). Dates are stored and sent in UTC;
 * what a person sees is evaluated in Asia/Tehran (DEVELOPMENT_PLAN.md D11), never in the browser's zone.
 */
export const TEHRAN = "Asia/Tehran";

export interface JalaliDate {
  year: number;
  /** 1 (Farvardin) to 12 (Esfand). */
  month: number;
  day: number;
  hour: number;
  minute: number;
}

export type JalaliStyle = "date" | "time" | "datetime" | "numeric";

const cache = new Map<string, Intl.DateTimeFormat>();
function formatter(key: string, locale: string, options: Intl.DateTimeFormatOptions) {
  let f = cache.get(key);
  if (!f) {
    f = new Intl.DateTimeFormat(locale, { timeZone: TEHRAN, ...options });
    cache.set(key, f);
  }
  return f;
}

function toDate(input: string | Date): Date | null {
  const d = typeof input === "string" ? new Date(input) : input;
  return Number.isNaN(d.getTime()) ? null : d;
}

/** The Jalali calendar fields of an instant, as numbers, in Tehran time. `null` for an invalid date. */
export function toJalali(input: string | Date): JalaliDate | null {
  const d = toDate(input);
  if (!d) return null;
  const parts = formatter("parts", "fa-IR-u-ca-persian-nu-latn", {
    year: "numeric",
    month: "numeric",
    day: "numeric",
    hour: "numeric",
    minute: "numeric",
    hourCycle: "h23",
  }).formatToParts(d);
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value);
  return {
    year: get("year"),
    month: get("month"),
    day: get("day"),
    hour: get("hour"),
    minute: get("minute"),
  };
}

/**
 * `date`: `۱۰ آذر ۱۴۰۵`; `time`: `۱۴:۳۰`; `datetime`: both; `numeric`: `۱۴۰۵/۰۹/۱۰`.
 * An invalid or missing date renders as `—`.
 */
export function formatJalali(
  input: string | Date | null | undefined,
  style: JalaliStyle = "date",
): string {
  const d = input == null ? null : toDate(input);
  if (!d) return "—";
  const persian = "fa-IR-u-ca-persian";
  switch (style) {
    case "date":
      return formatter("date", persian, { year: "numeric", month: "long", day: "numeric" }).format(
        d,
      );
    case "time":
      return formatter("time", "fa-IR", {
        hour: "2-digit",
        minute: "2-digit",
        hourCycle: "h23",
      }).format(d);
    case "numeric":
      return formatter("numeric", persian, {
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
      }).format(d);
    case "datetime":
      return `${formatJalali(d, "date")}، ${formatJalali(d, "time")}`;
  }
}
