/**
 * All admin copy in one place (formal administrative Persian, DEVELOPMENT_PLAN.md D12). Components import
 * `t` and never hold literal Persian sentences, so tone and terms stay consistent and are easy to review.
 * Error copy lives in `problem-messages.ts`. Numbers and dates are rendered through `@amin/fa-kit`, not here.
 */
import { faDigits } from "@amin/fa-kit";

export const t = {
  appName: "پنل مدیریت امین",
  appNameShort: "امین",
  loading: "در حال بارگذاری…",
  retry: "تلاش دوباره",
  cancel: "انصراف",
  confirm: "تأیید",
  close: "بستن",
  save: "ذخیره",
  copy: "کپی",
  copied: "کپی شد",
  reveal: "نمایش",
  hide: "پنهان‌سازی",
  yes: "بله",
  no: "خیر",
  skipToContent: "رفتن به محتوای اصلی",
  requestId: "شناسه‌ی درخواست",
  copyRequestId: "کپی شناسه‌ی درخواست",

  env: {
    development: "محیط توسعه",
    staging: "آزمایشی",
    production: "عملیاتی",
  },

  nav: {
    label: "منوی اصلی",
    dashboard: "پیشخوان",
    staff: "کارکنان و نقش‌ها",
    me: "حساب من",
    logout: "خروج",
  },

  login: {
    title: "ورود به پنل مدیریت",
    intro:
      "برای ورود، نام کاربری و رمز عبور خود را وارد کنید. در مرحله‌ی بعد کد تأیید دومرحله‌ای لازم است.",
    login: "نام کاربری",
    password: "رمز عبور",
    submit: "ادامه",
    submitting: "در حال بررسی…",
    sessionEnded: "نشست شما پایان یافته است. لطفاً دوباره وارد شوید.",
  },

  totp: {
    title: "کد تأیید دومرحله‌ای",
    intro: "کد ۶ رقمی نمایش‌داده‌شده در برنامه‌ی احراز هویت (Authenticator) را وارد کنید.",
    code: "کد ۶ رقمی",
    recoveryTitle: "استفاده از کد بازیابی",
    recoveryIntro: "یکی از کدهای بازیابی خود را وارد کنید. هر کد فقط یک بار قابل استفاده است.",
    recoveryCode: "کد بازیابی",
    useRecovery: "کد بازیابی دارم",
    useApp: "استفاده از برنامه‌ی احراز هویت",
    submit: "ورود",
    submitting: "در حال بررسی…",
    back: "بازگشت به صفحه‌ی ورود",
  },

  enroll: {
    title: "راه‌اندازی احراز هویت دومرحله‌ای",
    intro: "برای ادامه باید برنامه‌ی احراز هویت را برای حساب خود راه‌اندازی کنید.",
    step1: "۱. نمایه‌ی زیر را با برنامه‌ی احراز هویت اسکن کنید.",
    qrLabel: "کد QR برای برنامه‌ی احراز هویت",
    manualTitle: "ورود دستی کلید",
    manualHint:
      "اگر اسکن ممکن نیست، این کلید را در برنامه وارد کنید. کلید فقط در همین صفحه نمایش داده می‌شود.",
    step2: "۲. کد ۶ رقمی نمایش‌داده‌شده در برنامه را وارد کنید.",
    code: "کد ۶ رقمی",
    submit: "تأیید و فعال‌سازی",
    submitting: "در حال بررسی…",
    start: "شروع راه‌اندازی",
    starting: "در حال آماده‌سازی…",
    codesTitle: "کدهای بازیابی",
    codesWarning:
      "این کدها فقط یک بار نمایش داده می‌شوند. اگر دسترسی به برنامه‌ی احراز هویت را از دست بدهید، فقط با این کدها می‌توانید وارد شوید. آن‌ها را در جای امن و خارج از این دستگاه نگهداری کنید.",
    codesSaved: "کدها را در جای امن ذخیره کرده‌ام.",
    saveFile: "ذخیره به‌صورت فایل",
    continue: "ادامه به پنل",
  },

  dashboard: {
    title: "پیشخوان",
    welcome: (name: string) => `${name}، خوش آمدید.`,
    soon: "این بخش در مراحل بعدی فعال می‌شود.",
    cards: {
      approvals: "تأییدهای در انتظار من",
      disputes: "پرونده‌های واگذارشده",
      alerts: "هشدارهای باز",
      numbers: "شاخص‌های امروز",
    },
  },

  me: {
    title: "حساب من",
    profile: "مشخصات",
    name: "نام",
    login: "نام کاربری",
    role: "نقش",
    permissions: "مجوزهای نقش من",
    session: "نشست جاری",
    sessionStarted: "آغاز نشست",
    sessionEnds: "پایان قطعی نشست",
    sessionIdle: "قطع خودکار پس از عدم فعالیت",
    idleMinutes: (n: number) => `${faDigits(n)} دقیقه`,
    password: "تغییر رمز عبور",
    forcedPassword: "رمز عبور موقت شما باید پیش از ادامه‌ی کار تغییر کند.",
    currentPassword: "رمز عبور فعلی",
    newPassword: "رمز عبور جدید",
    repeatPassword: "تکرار رمز عبور جدید",
    passwordHint:
      "دست‌کم ۱۲ نویسه؛ شامل نام کاربری یا نام شما و رمزهای رایج نباشد. پس از تغییر، نشست‌های دیگر شما بسته می‌شود.",
    passwordMismatch: "رمز جدید و تکرار آن یکسان نیست.",
    passwordChanged: "رمز عبور تغییر کرد.",
    changePassword: "تغییر رمز عبور",
    recovery: "کدهای بازیابی",
    recoveryIntro:
      "با ساخت کدهای جدید، کدهای قبلی از کار می‌افتند. کدهای جدید فقط یک بار نمایش داده می‌شوند.",
    regenerate: "ساخت کدهای بازیابی جدید",
    newCodes: "کدهای بازیابی جدید",
  },

  reauth: {
    title: "تأیید هویت مجدد",
    intro:
      "این اقدام حساس است. کد ۶ رقمی فعلی برنامه‌ی احراز هویت (یا یک کد بازیابی) را وارد کنید.",
    code: "کد تأیید",
    submit: "تأیید",
  },

  staff: {
    title: "کارکنان و نقش‌ها",
    intro: "ایجاد و مدیریت حساب کارکنان. تغییر نقش‌ها و بازنشانی‌ها در سابقه‌ی حسابرسی ثبت می‌شود.",
    forbidden: "شما به این بخش دسترسی ندارید.",
    add: "افزودن کارمند",
    empty: "هنوز کارمندی ثبت نشده است.",
    columns: {
      name: "نام",
      login: "نام کاربری",
      role: "نقش",
      status: "وضعیت",
      totp: "دومرحله‌ای",
      created: "تاریخ ایجاد",
      actions: "اقدام‌ها",
    },
    status: { active: "فعال", disabled: "غیرفعال" },
    totp: { enrolled: "فعال", pending: "راه‌اندازی نشده" },
    mustChange: "رمز موقت",
    create: {
      title: "افزودن کارمند",
      name: "نام و نام خانوادگی",
      login: "نام کاربری (نشانی ایمیل سازمانی)",
      role: "نقش",
      password: "رمز عبور موقت",
      passwordHint:
        "رمز موقت را به‌صورت امن به کارمند تحویل دهید. او باید هنگام نخستین ورود آن را تغییر دهد و احراز هویت دومرحله‌ای را راه‌اندازی کند.",
      generate: "ساخت رمز تصادفی",
      submit: "ایجاد حساب",
      done: "حساب کارمند ایجاد شد.",
    },
    role: {
      action: "تغییر نقش",
      title: (name: string) => `تغییر نقش ${name}`,
      intro:
        "تغییر نقش فوراً اعمال می‌شود و فقط مدیر سیستم می‌تواند آن را انجام دهد. تأیید مجدد با کد دومرحله‌ای لازم است.",
      select: "نقش جدید",
      submit: "اعمال نقش",
      done: "نقش تغییر کرد.",
    },
    toggle: {
      disable: "غیرفعال‌سازی",
      enable: "فعال‌سازی",
      disableTitle: (name: string) => `غیرفعال‌سازی ${name}`,
      disableIntro: "با غیرفعال‌سازی، همه‌ی نشست‌های این کارمند بلافاصله بسته می‌شود.",
      disabled: "حساب غیرفعال شد.",
      enabled: "حساب فعال شد.",
    },
  },

  errors: {
    title: "مشکلی پیش آمد",
    pageBody: "صفحه باز نشد. اگر مشکل ادامه داشت، شناسه‌ی زیر را به تیم فنی اطلاع دهید.",
    notFoundTitle: "صفحه پیدا نشد",
    notFoundBody: "نشانی واردشده وجود ندارد یا جابه‌جا شده است.",
    home: "بازگشت به پیشخوان",
    forbiddenTitle: "دسترسی ندارید",
    forbiddenBody: "نقش شما اجازه‌ی مشاهده‌ی این بخش را نمی‌دهد.",
    loadFailed: "بارگذاری اطلاعات انجام نشد.",
  },

  roles: {
    support: "پشتیبانی",
    finance_maker: "کارشناس مالی (ثبت‌کننده)",
    finance_checker: "ناظر مالی (تأییدکننده)",
    compliance: "انطباق",
    compliance_lead: "سرپرست انطباق",
    config_admin: "مدیر پیکربندی",
    management: "مدیریت",
    auditor: "حسابرس",
    super_admin: "مدیر سیستم",
  } as Record<string, string>,
} as const;

/** The Persian name of a role id, or the id itself for a role added later. */
export const roleName = (id: string) => t.roles[id] ?? id;
