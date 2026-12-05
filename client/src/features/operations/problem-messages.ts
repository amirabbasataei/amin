import { KYC_LEVELS } from "@/features/kyc/levels";
import { date, formatAmount, rial } from "@/lib/format";
import type { Problem } from "@/lib/problem";

/** The fixed three-part message of the customer journey: where is my money, what happened, what next. */
export interface ProblemMessage {
  title: string;
  where: string;
  what: string;
  next: string;
  action?: { label: string; href: string };
}

const UNCHANGED = "موجودی شما بدون تغییر در حساب شماست.";
const NOT_CHARGED = "مبلغی از کارت یا کیف شما کم نشده است.";
const NOT_ADDED = "چیزی به کیف شما اضافه نشده است.";
const AGAIN = { label: "شارژ دوباره", href: "/topup" };

/** Rial from the sample (a number) or from the API (a string of minor units, which for rial are rial). */
const money = (v: number | string) => (typeof v === "string" ? `${formatAmount(v)} ریال` : rial(v));
const kycLevel = (level: number) => KYC_LEVELS[level] ?? KYC_LEVELS[0];

/**
 * The single place where error codes (DEVELOPMENT_PLAN.md §5) become Persian copy. Pages and
 * `check()` never build messages: they return or pass a `Problem`. When the API arrives, the same
 * function renders the `code` and `params` of a problem+json response.
 */
export function problemMessage(p: Problem): ProblemMessage {
  switch (p.code) {
    case "ACCOUNT_READ_ONLY":
      return p.params.stage === "moving"
        ? {
            title: "انتقال گروه شما در جریان است",
            where: "دارایی شما در حال انتقال و مغایرت‌گیری است و چیزی از آن کم نمی‌شود.",
            what: "در این بازه عملیات مالی موقتاً بسته است.",
            next: "پس از پایان انتقال، گزارش مقایسه را می‌بینید.",
            action: { label: "دیدن وضعیت انتقال", href: "/migration" },
          }
        : {
            title: "حساب شما هنوز منتقل نشده",
            where: "موجودی شما فعلاً در حساب قبلی‌تان است.",
            what: "امین تا زمان انتقال گروه شما فقط موجودی را نمایش می‌دهد.",
            next: "تا آن زمان از حساب قبلی استفاده کنید.",
            action: { label: "زمان انتقال من", href: "/migration" },
          };

    case "PRODUCT_UNAVAILABLE":
      return {
        title: "این بخش فعلاً در دسترس نیست",
        where: UNCHANGED,
        what: "این بخش موقتاً بسته است.",
        next: "کمی بعد دوباره امتحان کنید.",
      };

    case "FUNDS_FROZEN":
      return {
        title: "این مبلغ موقتاً مسدود است",
        where: "موجودی در همین جیب باقی است.",
        what: "برای این موجودی یک بررسی باز است.",
        next: "با پشتیبانی تماس بگیرید: ۰۲۱-۹۱۰۰۰۰۰۰",
      };

    case "POCKET_LOCKED":
      return {
        title: "این جیب قفل است",
        where: "پول شما امن در همین جیب است.",
        what: `این جیب را خودتان تا ${date(p.params.until)} قفل کرده‌اید.`,
        next: "بعد از این تاریخ آزاد می‌شود. واریز به جیب همچنان ممکن است.",
      };

    case "KYC_REQUIRED": {
      const need = kycLevel(p.params.required);
      return {
        title: `این عملیات به سطح «${need.label}» نیاز دارد`,
        where: UNCHANGED,
        what: `سطح فعلی شما «${kycLevel(p.params.current).label}» است.`,
        next: `${need.needs}؛ ${need.eta}.`,
        action: { label: "تکمیل احراز هویت", href: "/verify" },
      };
    }

    case "BANK_UNVERIFIED":
      return {
        title: "این حساب بانکی هنوز تأیید نشده",
        where: UNCHANGED,
        what: "برداشت فقط به حساب تأییدشده به نام خودتان ممکن است.",
        next: "حساب را تأیید کنید؛ معمولاً چند ثانیه طول می‌کشد.",
        action: { label: "تأیید حساب", href: "/settings" },
      };

    case "DAILY_LIMIT": {
      const { scope, left, kyc } = p.params;
      const perTx = scope === "per_tx";
      return {
        title: perTx
          ? "مبلغ از سقف هر تراکنش بیشتر است"
          : scope === "withdraw"
            ? "سقف برداشت امروز پر می‌شود"
            : "سقف تراکنش امروز پر می‌شود",
        where: UNCHANGED,
        what: perTx
          ? `سقف هر تراکنش ${money(left)} است.`
          : `از سقف ${scope === "withdraw" ? "برداشت" : "تراکنش"} امروز ${money(left)} مانده است.`,
        next:
          kyc < 3
            ? "مبلغ را کم کنید یا با تکمیل احراز، سقف را بالا ببرید."
            : "مبلغ را کم کنید یا فردا ادامه دهید.",
        action: kyc < 3 ? { label: "افزایش سقف", href: "/verify" } : undefined,
      };
    }

    case "ASSET_RULE": {
      const { reason, detail, unlockAt } = p.params;
      switch (reason) {
        case "not_transferable":
          return {
            title: "این دارایی جابه‌جا نمی‌شود",
            where: UNCHANGED,
            what: detail ?? "قانون این دارایی اجازه‌ی جابه‌جایی نمی‌دهد.",
            next: "این دارایی در جیب کریمان می‌ماند و گزارش اثرش را همان‌جا می‌بینید.",
          };
        case "settling":
          return {
            title: "این موجودی فعلاً جابه‌جا نمی‌شود",
            where: UNCHANGED,
            what: "موجودی در انتظار تسویه یا وثیقه‌شده قابل جابه‌جایی نیست.",
            next: "پس از آزاد شدن دوباره امتحان کنید.",
          };
        case "not_convertible":
          return {
            title: "این دارایی قابل تبدیل نیست",
            where: "دارایی شما بدون تغییر در همین جیب است.",
            what: detail ?? "قانون این دارایی اجازه‌ی تبدیل نمی‌دهد.",
            next: unlockAt
              ? `تاریخ آزاد شدن: ${date(unlockAt)}`
              : "تا پایان دوره می‌توانید سودش را دریافت کنید.",
          };
        case "locked":
          return {
            title: "این موجودی هنوز قفل است",
            where: "دارایی شما بدون تغییر در همین جیب است.",
            what: "در دوره‌ی قفل تبدیل ممکن نیست.",
            next: unlockAt
              ? `تاریخ آزاد شدن: ${date(unlockAt)}`
              : "پس از پایان قفل دوباره امتحان کنید.",
          };
      }
      break;
    }

    case "INSUFFICIENT_FUNDS":
      return {
        title: "موجودی این جیب کافی نیست",
        where: UNCHANGED,
        what: `موجودی قابل‌استفاده ${rial(p.params.available)} است.`,
        next: "مبلغ را کم کنید یا حساب را شارژ کنید.",
        action: { label: "شارژ حساب", href: "/topup" },
      };

    case "QUOTE_EXPIRED":
      return {
        title: "مهلت این نرخ تمام شد",
        where: UNCHANGED,
        what: "نرخ پیش‌فاکتور دیگر معتبر نیست.",
        next: "برای ادامه، نرخ جدید بگیرید.",
      };

    case "PAYMENT_FAILED":
      return {
        title: "پرداخت انجام نشد",
        where: NOT_ADDED,
        what: "بانک پرداخت را تأیید نکرد. اگر از حساب بانکی‌تان کم شده باشد، بانک تا ۷۲ ساعت آن را برمی‌گرداند.",
        next: "می‌توانید دوباره شارژ کنید.",
        action: AGAIN,
      };

    case "PAYMENT_CANCELLED":
      return {
        title: "پرداخت لغو شد",
        where: NOT_ADDED,
        what: "پرداخت در درگاه کامل نشد. اگر از کارتتان کم شده باشد، بانک آن را برمی‌گرداند.",
        next: "هر وقت خواستید دوباره شارژ کنید.",
        action: AGAIN,
      };

    case "PAYMENT_EXPIRED":
      return {
        title: "مهلت پرداخت تمام شد",
        where: NOT_ADDED,
        what: "در مهلت پرداخت نتیجه‌ای از بانک نرسید.",
        next: "اگر پرداخت کرده‌اید، با تأیید بانک خودش اضافه می‌شود؛ وگرنه دوباره شارژ کنید.",
        action: AGAIN,
      };

    case "PAYMENT_REVIEW":
      return {
        title: "این پرداخت در حال بررسی است",
        where: "مبلغ هنوز به کیف شما اضافه نشده است.",
        what: "نتیجه‌ی این پرداخت خودکار روشن نشد و باید بررسی شود.",
        next: "دوباره پرداخت نکنید. در تماس با پشتیبانی شناسه‌ی پرداخت را بگویید.",
      };

    case "PSP_UNAVAILABLE":
      return {
        title: "درگاه پرداخت در دسترس نیست",
        where: NOT_CHARGED,
        what: "درگاه به درخواست ما پاسخ نداد.",
        next: "کمی بعد دوباره امتحان کنید.",
      };

    case "AMOUNT_OUT_OF_RANGE":
      return {
        title: "این مبلغ قابل پرداخت نیست",
        where: NOT_CHARGED,
        what: `مبلغ باید بین ${money(p.params.minMinor)} و ${money(p.params.maxMinor)} باشد.`,
        next: "مبلغ را تغییر دهید.",
      };

    case "ACCOUNT_SUSPENDED":
      return {
        title: "حساب شما فعال نیست",
        where: UNCHANGED,
        what: "عملیات مالی برای این حساب بسته است.",
        next: "با پشتیبانی تماس بگیرید.",
      };

    case "NOT_SENT":
      return {
        title: "درخواست انجام نشد",
        where: NOT_CHARGED,
        what: p.params.reason,
        next: "دوباره امتحان کنید.",
      };

    case "PAYOUT_RETURNED":
      return {
        title: "برداشت ناموفق؛ مبلغ به حساب شما برگشت",
        where: `${rial(p.params.amount)} در ${p.params.pocket} است و کارمزدی کم نشده.`,
        what: "بانک مقصد واریز را برگشت زد.",
        next: "شماره‌ی شبا را بررسی کنید و دوباره برداشت کنید.",
        action: { label: "حساب‌های بانکی", href: "/settings" },
      };

    case "GIFT_CODE_INVALID":
      return {
        title: "این کد پیدا نشد. کد را دوباره بررسی کنید.",
        where: UNCHANGED,
        what: "کارت هدیه‌ای با این کد ثبت نشده است.",
        next: "کد را همان‌طور که فرستنده داده وارد کنید.",
      };

    case "GIFT_CODE_USED":
      return {
        title: "این کارت هدیه قبلاً استفاده شده است.",
        where: UNCHANGED,
        what: "هر کارت هدیه فقط یک بار دریافت می‌شود.",
        next: "از فرستنده کد دیگری بخواهید.",
      };
  }
  // ASSET_RULE reasons are exhaustive above; this is only reached by a malformed API response.
  return {
    title: "عملیات انجام نشد",
    where: UNCHANGED,
    what: "درخواست شما پذیرفته نشد.",
    next: "دوباره امتحان کنید یا با پشتیبانی تماس بگیرید.",
  };
}
