import { faDigits } from "@amin/fa-kit";
import { ApiError, type ClientProblemCode, type ProblemCode } from "@/lib/api/problem";

/**
 * The only place an API error code becomes text for a person (formal administrative Persian, D12).
 * Server titles are English and are never shown. `params` can refine the sentence (a password-policy reason,
 * how long to wait) but never carries personal data.
 */
type Code = ProblemCode | ClientProblemCode;
type Params = Readonly<Record<string, unknown>>;
type Message = string | ((params: Params) => string);

const PASSWORD_REASONS: Record<string, string> = {
  too_short: "رمز عبور باید دست‌کم ۱۲ نویسه باشد.",
  too_long: "رمز عبور بیش از حد طولانی است.",
  breached: "این رمز عبور رایج یا در فهرست رمزهای افشاشده است؛ رمز دیگری انتخاب کنید.",
  too_simple: "رمز عبور بیش از حد ساده است و نویسه‌های متنوع ندارد.",
  contains_identity: "رمز عبور نباید شامل نام کاربری یا نام شما باشد.",
  same_as_current: "رمز جدید باید با رمز فعلی متفاوت باشد.",
};

const waitHint = (p: Params) => {
  const s = typeof p.retryAfterSeconds === "number" ? p.retryAfterSeconds : 0;
  if (s <= 0) return "اندکی بعد دوباره تلاش کنید.";
  const minutes = Math.ceil(s / 60);
  return `حدود ${faDigits(minutes)} دقیقه‌ی دیگر دوباره تلاش کنید.`;
};

const MESSAGES: Partial<Record<Code, Message>> = {
  INVALID_CREDENTIALS: "نام کاربری یا رمز عبور صحیح نیست.",
  TOTP_INVALID: "کد واردشده صحیح نیست یا پیش‌تر استفاده شده است.",
  TOTP_REQUIRED: "ورود شما هنوز با کد تأیید دومرحله‌ای تکمیل نشده است.",
  TOTP_ALREADY_ENROLLED: "احراز هویت دومرحله‌ای پیش‌تر برای این حساب فعال شده است.",
  STAFF_LOCKED: (p) => `به دلیل تلاش‌های ناموفق پیاپی، ورود موقتاً مسدود شد. ${waitHint(p)}`,
  RATE_LIMITED: (p) => `تعداد درخواست‌ها بیش از حد مجاز است. ${waitHint(p)}`,
  UNAUTHENTICATED: "نشست شما پایان یافته است. لطفاً دوباره وارد شوید.",
  PASSWORD_POLICY: (p) =>
    PASSWORD_REASONS[String(p.reason)] ?? "رمز عبور با سیاست امنیتی سازمان سازگار نیست.",
  PASSWORD_CHANGE_REQUIRED: "پیش از ادامه باید رمز عبور موقت خود را تغییر دهید.",
  REAUTH_REQUIRED:
    "برای انجام این اقدام باید دوباره با کد تأیید دومرحله‌ای هویت خود را تأیید کنید.",
  FORBIDDEN: (p) =>
    p.reason === "super_admin_only"
      ? "این اقدام فقط توسط مدیر سیستم قابل انجام است."
      : "شما مجوز انجام این اقدام را ندارید.",
  IP_NOT_ALLOWED: "دسترسی از این نشانی شبکه مجاز نیست.",
  CSRF_INVALID: "اعتبار نشست مرورگر پایان یافته است. صفحه را بازآوری کنید و دوباره تلاش کنید.",
  CONFLICT:
    "این اقدام با وضعیت فعلی سازگار نیست؛ برای نمونه نام کاربری تکراری است یا اقدام روی حساب خودتان مجاز نیست.",
  NOT_FOUND: "مورد درخواستی پیدا نشد.",
  DISPUTE_STATE:
    "وضعیت پرونده تغییر کرده است یا این اقدام در وضعیت کنونی ممکن نیست. صفحه را بازآوری کنید.",
  DISPUTE_TRANSACTION_UNKNOWN: "این مرجع تراکنش متعلق به این کاربر نیست.",
  DISPUTE_ASSIGNEE_INVALID: "این کارمند نمی‌تواند مسئول پرونده باشد.",
  VALIDATION: "اطلاعات واردشده معتبر نیست. موارد مشخص‌شده را بررسی کنید.",
  BAD_REQUEST: "درخواست ارسالی معتبر نیست.",
  IDEMPOTENCY_KEY_REQUIRED: "درخواست ناقص ارسال شد. صفحه را بازآوری کنید و دوباره تلاش کنید.",
  IDEMPOTENCY_KEY_REUSED: "این درخواست با درخواست قبلی ناسازگار است. صفحه را بازآوری کنید.",
  IDEMPOTENCY_IN_PROGRESS: "همین درخواست هم‌اکنون در حال پردازش است. اندکی صبر کنید.",
  NETWORK: "ارتباط با سرور برقرار نشد. اتصال شبکه را بررسی کنید.",
  TIMEOUT: "پاسخی از سرور دریافت نشد. دوباره تلاش کنید.",
  INTERNAL: "خطای غیرمنتظره‌ای رخ داد. در صورت تکرار، شناسه‌ی درخواست را به تیم فنی اطلاع دهید.",
};

export const UNKNOWN_ERROR_MESSAGE =
  "خطای غیرمنتظره‌ای رخ داد. در صورت تکرار، شناسه‌ی درخواست را به تیم فنی اطلاع دهید.";

/** Codes the admin screens of this phase can meet; a test checks each has copy. */
export const COVERED_CODES = Object.keys(MESSAGES) as Code[];

/** Persian text for any thrown value. */
export function problemMessage(error: unknown): string {
  if (!(error instanceof ApiError)) return UNKNOWN_ERROR_MESSAGE;
  const message = MESSAGES[error.code];
  if (message === undefined) return UNKNOWN_ERROR_MESSAGE;
  return typeof message === "function" ? message(error.params) : message;
}
