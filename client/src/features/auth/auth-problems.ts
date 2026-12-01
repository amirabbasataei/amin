import { fa } from "@/lib/format";
import { PasskeyCeremonyError } from "./passkey";

/**
 * Short Persian copy for sign-in and step-up failures. The money flows use the three-part messages of
 * `features/operations/problem-messages.ts`; nothing here concerns a balance, so one sentence is enough.
 * This is the only place where these error codes become text.
 */
interface ApiProblemLike {
  code: string;
  params?: Record<string, unknown>;
}

const isProblem = (e: unknown): e is ApiProblemLike =>
  typeof e === "object" &&
  e !== null &&
  typeof (e as { code?: unknown }).code === "string" &&
  !(e instanceof PasskeyCeremonyError);

const wait = (params: ApiProblemLike["params"]): string => {
  const s = Number(params?.retryAfterSeconds);
  if (!Number.isFinite(s) || s <= 0) return "کمی بعد";
  return s >= 90 ? `${fa(Math.ceil(s / 60))} دقیقه‌ی دیگر` : `${fa(Math.ceil(s))} ثانیه‌ی دیگر`;
};

export function authProblemText(error: unknown): string {
  if (error instanceof PasskeyCeremonyError) {
    switch (error.kind) {
      case "unsupported":
        return "این مرورگر یا دستگاه از اثرانگشت و چهره پشتیبانی نمی‌کند.";
      case "cancelled":
        return "تأیید انجام نشد. دوباره امتحان کنید.";
      case "already_registered":
        return "این دستگاه قبلاً اضافه شده است.";
      case "failed":
        return "اثرانگشت یا چهره در دسترس نیست. با کد پیامکی ادامه دهید.";
    }
  }
  if (isProblem(error)) {
    switch (error.code) {
      case "OTP_INVALID": {
        const left = Number(error.params?.attemptsLeft);
        return Number.isFinite(left) && left > 0
          ? `کد درست نیست. ${fa(left)} بار دیگر می‌توانید امتحان کنید.`
          : "کد درست نیست یا منقضی شده. کد تازه بگیرید.";
      }
      case "OTP_LOCKED":
        return `چند بار کد اشتباه وارد شد. ${wait(error.params)} دوباره امتحان کنید.`;
      case "RATE_LIMITED":
        return `درخواست‌ها زیاد بود. ${wait(error.params)} دوباره امتحان کنید.`;
      case "SMS_UNAVAILABLE":
        return "پیامک فرستاده نشد. کمی بعد دوباره امتحان کنید.";
      case "PASSKEY_INVALID":
        return "اثرانگشت یا چهره تأیید نشد. دوباره امتحان کنید یا کد پیامکی بگیرید.";
      case "PASSKEY_LIMIT":
        return "تعداد دستگاه‌های ثبت‌شده به سقف رسیده. یکی را حذف کنید.";
      case "ACCOUNT_SUSPENDED":
        return "این حساب فعال نیست. با پشتیبانی تماس بگیرید.";
    }
  }
  return "انجام نشد. دوباره امتحان کنید.";
}
