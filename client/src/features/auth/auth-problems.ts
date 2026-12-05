import { isProblemLike, problemText, waitText } from "@/features/errors/problem-text";
import { fa } from "@/lib/format";
import { PasskeyCeremonyError } from "./passkey";

/**
 * Short Persian copy for sign-in and step-up failures. The money flows use the three-part messages of
 * `features/operations/problem-messages.ts`; nothing here concerns a balance, so one sentence is enough.
 * Anything that is not about signing in falls back to `features/errors/problem-text.ts`.
 */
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
  if (isProblemLike(error)) {
    switch (error.code) {
      case "OTP_INVALID": {
        const left = Number(error.params?.attemptsLeft);
        return Number.isFinite(left) && left > 0
          ? `کد درست نیست. ${fa(left)} بار دیگر می‌توانید امتحان کنید.`
          : "کد درست نیست یا منقضی شده. کد تازه بگیرید.";
      }
      case "OTP_LOCKED":
        return `چند بار کد اشتباه وارد شد. ${waitText(error.params)} دوباره امتحان کنید.`;
      case "SMS_UNAVAILABLE":
        return "پیامک فرستاده نشد. کمی بعد دوباره امتحان کنید.";
      case "PASSKEY_INVALID":
        return "اثرانگشت یا چهره تأیید نشد. دوباره امتحان کنید یا کد پیامکی بگیرید.";
      case "PASSKEY_LIMIT":
        return "تعداد دستگاه‌های ثبت‌شده به سقف رسیده. یکی را حذف کنید.";
    }
  }
  return problemText(error);
}
