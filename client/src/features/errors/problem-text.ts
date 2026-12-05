import { fa, formatJalali } from "@/lib/format";

/**
 * One-sentence Persian copy for API refusals outside the money flows: reading data, identity checks, bank
 * accounts, pockets. The money flows use the three-part messages of
 * `features/operations/problem-messages.ts`; sign-in and passkey codes are in `features/auth/auth-problems.ts`,
 * which falls back to this.
 */
export interface ProblemLike {
  code: string;
  params?: Readonly<Record<string, unknown>>;
}

export const isProblemLike = (e: unknown): e is ProblemLike =>
  typeof e === "object" && e !== null && typeof (e as { code?: unknown }).code === "string";

/** "۴۲ ثانیه‌ی دیگر", "۳ دقیقه‌ی دیگر" from a problem's `retryAfterSeconds`. */
export const waitText = (params: ProblemLike["params"]): string => {
  const s = Number(params?.retryAfterSeconds);
  if (!Number.isFinite(s) || s <= 0) return "کمی بعد";
  return s >= 90 ? `${fa(Math.ceil(s / 60))} دقیقه‌ی دیگر` : `${fa(Math.ceil(s))} ثانیه‌ی دیگر`;
};

export const FALLBACK_TEXT = "انجام نشد. دوباره امتحان کنید.";

const TEXT: Record<string, string> = {
  NETWORK: "ارتباط با امین برقرار نشد. اینترنت را بررسی کنید و دوباره امتحان کنید.",
  TIMEOUT: "پاسخی نرسید. کمی بعد دوباره امتحان کنید.",
  CSRF_INVALID: "صفحه قدیمی شده است. دوباره امتحان کنید.",
  VALIDATION: "اطلاعات واردشده درست نیست. دوباره بررسی کنید.",
  NOT_FOUND: "این مورد پیدا نشد.",
  UNAUTHENTICATED: "برای ادامه دوباره وارد شوید.",
  IDEMPOTENCY_IN_PROGRESS: "درخواست قبلی هنوز در حال انجام است. چند لحظه صبر کنید.",
  ACCOUNT_SUSPENDED: "این حساب فعال نیست. با پشتیبانی تماس بگیرید.",
  ACCOUNT_READ_ONLY: "حساب شما فعلاً فقط نمایشی است.",
  PRODUCT_UNAVAILABLE: "این بخش موقتاً بسته است. کمی بعد دوباره امتحان کنید.",
  FUNDS_FROZEN: "این موجودی موقتاً مسدود است. با پشتیبانی تماس بگیرید.",
  INSUFFICIENT_FUNDS: "موجودی کافی نیست.",
  KYC_REQUIRED: "برای این کار اول احراز هویت را کامل کنید.",
  POCKET_LIMIT: "به سقف تعداد جیب‌ها رسیده‌اید.",
  NATIONAL_ID_INVALID: "کد ملی درست نیست. ده رقم آن را دوباره بررسی کنید.",
  KYC_IDENTITY_MISMATCH: "این کد ملی به نام صاحب این شماره‌ی موبایل نیست.",
  KYC_IDENTITY_IN_USE: "با این کد ملی حساب دیگری ساخته شده است. با پشتیبانی تماس بگیرید.",
  KYC_ALREADY_VERIFIED: "هویت شما قبلاً تأیید شده است.",
  KYC_PREREQUISITE: "اول سطح قبلی را کامل کنید.",
  KYC_CASE_OPEN: "یک بررسی برای این سطح در جریان است.",
  KYC_PROVIDER_UNAVAILABLE: "سامانه‌ی استعلام در دسترس نیست. کمی بعد دوباره امتحان کنید.",
  IBAN_INVALID: "شماره‌ی شبا درست نیست. دوباره بررسی کنید.",
  IBAN_NOT_FOUND: "برای این شبا حساب فعالی پیدا نشد.",
  BANK_OWNER_MISMATCH: "این حساب به نام شما نیست. فقط حساب خودتان را می‌شود اضافه کرد.",
  BANK_ACCOUNT_EXISTS: "این حساب قبلاً اضافه شده است.",
  BANK_ACCOUNT_LIMIT: "به سقف تعداد حساب‌های بانکی رسیده‌اید. یکی را حذف کنید.",
  AMOUNT_OUT_OF_RANGE: "این مبلغ خارج از بازه‌ی مجاز است.",
  PSP_UNAVAILABLE: "درگاه پرداخت در دسترس نیست. کمی بعد دوباره امتحان کنید.",
};

export function problemText(error: unknown): string {
  if (!isProblemLike(error)) return FALLBACK_TEXT;
  const { code, params } = error;
  if (code === "RATE_LIMITED")
    return `درخواست‌ها زیاد بود. ${waitText(params)} دوباره امتحان کنید.`;
  if (code === "POCKET_LOCKED") {
    return typeof params?.until === "string"
      ? `این جیب تا ${formatJalali(params.until)} قفل است.`
      : "این جیب قفل است.";
  }
  if (code === "ASSET_RULE") {
    if (typeof params?.detail === "string") return params.detail;
    return params?.reason === "pocket_kind"
      ? "این کار فقط برای جیب‌های هدف ممکن است."
      : "قانون این دارایی اجازه‌ی این کار را نمی‌دهد.";
  }
  return TEXT[code] ?? FALLBACK_TEXT;
}
