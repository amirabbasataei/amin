const FLOW = [
  "توکن",
  "AgentId",
  "TraceId",
  "طرح",
  "خرید",
  "پاسخ سفارش",
  "پیگیری سفارش",
  "Policy",
  "افزایش",
  "کاهش",
  "تبدیل",
  "گزارش"
];

const session = {
  token: "",
  agentId: "1001",
  nationalCode: "0012345678",
  alias: "Gold",
  traceId: "",
  lastTraceId: "",
  orderId: "",
  policyId: "",
  paymentUrl: "",
  usedTraces: new Set()
};

const CHAPTERS = [
  {
    id: "auth",
    title: "احراز هویت",
    badge: "شروع مسیر",
    intro: "پیش از هر فراخوانی، لطفاً از سامانهٔ هویت Charisma IDP یک توکن معتبر دریافت کنید و آن را در سرآیند درخواست قرار دهید. شناسهٔ کلاینت از همین توکن استخراج می‌شود و نیازی به ارسال جداگانه در بدنه نیست.",
    notes: [
      "اگر پاسخ ۴۰۱ دریافت کردید، به این معناست که توکن وجود ندارد یا دیگر معتبر نیست. در این حالت لطفاً دوباره وارد شوید.",
      "پاسخ ۴۰۳ نشان می‌دهد هویت شما شناخته شده است، اما Scope لازم در توکن نیست. Scope اختصاصی هر سرویس در همان بخش آمده است."
    ],
    points: [
      ["روش احراز هویت", "توکن Bearer از Charisma IDP"],
      ["سرآیند لازم", "Authorization: Bearer <token>"],
      ["کد ۴۰۱", "احراز هویت معتبر نیست؛ لطفاً توکن را بررسی کنید."],
      ["کد ۴۰۳", "هویت تأیید شده، اما دسترسی این سرویس را ندارید."]
    ]
  },
  {
    id: "agent",
    title: "عامل و مستأجر سازمانی",
    badge: "زمینهٔ درخواست",
    intro: "برای درخواست‌هایی که سرآیند x-agent-id دارند، لطفاً همان AgentId را که در اختیارتان قرار می‌گیرد در این سرآیند بگذارید.",
    points: [
      ["سرآیند", "x-agent-id: <agent-id>"],
      ["مقدار", "شناسه‌ای که از سوی سامانه در اختیار شما قرار می‌گیرد"]
    ]
  },
  {
    id: "trace",
    title: "شناسه ردیابی و جلوگیری از تکرار",
    badge: "پیش از ثبت سفارش",
    intro: "لطفاً پیش از ثبت هر سفارش جدید، یک TraceId تازه دریافت کنید. این شناسه هم برای دنبال‌کردن کل جریان به کار می‌رود و هم جلوی ثبت دوبارهٔ همان درخواست را می‌گیرد.",
    notes: [
      "درخواست کاملاً جدید نیازمند TraceId جدید است. اگر همان درخواست را به دلیل قطع شبکه یا خطای موقت دوباره می‌فرستید، لطفاً همان TraceId قبلی را نگه دارید.",
      "اگر هنگام تلاش مجدد شناسهٔ تازه‌ای بسازید، سامانه آن را سفارش دیگری می‌بیند و ممکن است عملیات تکراری ثبت شود."
    ],
    api: {
      method: "GET",
      path: "/api/trace/new-id",
      auth: "Authorize",
      scopes: ["توکن معتبر کافی است"],
      headers: ["Authorization"],
      required: [],
      next: "پس از دریافت TraceId، می‌توانید با آرامش وارد مرحلهٔ انتخاب طرح و سپس خرید شوید.",
      simulate: "trace"
    }
  },
  {
    id: "direct",
    title: "تفاوت مستقیم و غیرمستقیم",
    badge: "مدل ذهنی",
    intro: "مستقیم و غیرمستقیم دو نوع متفاوت از خرید یا افزایش نیستند. تفاوت در این است که تعامل مالی با مشتری را چه کسی انجام می‌دهد.",
    notes: [
      "اگر دریافت وجه یا پرداخت وجه به مشتری را خود این سامانه انجام دهد، مسیر غیرمستقیم است.",
      "اگر شخص ثالث تعامل مالی را انجام دهد و اینجا فقط تراکنش ثبت شود، مسیر مستقیم است."
    ],
    compare: [
      ["غیرمستقیم", "تعامل مالی با مشتری، مانند دریافت وجه یا پرداخت وجه، توسط همین سامانه انجام می‌شود."],
      ["مستقیم", "شخص ثالث تعامل مالی را انجام می‌دهد و این سامانه فقط تراکنش را ثبت می‌کند."]
    ]
  },
  {
    id: "plans",
    title: "دریافت نام مستعار طرح",
    badge: "پیش از خرید",
    intro: "برای انتخاب طرح از AliasName استفاده می‌شود. مقدار معتبر را از همین سرویس، یعنی فهرست طرح‌های فعال، دریافت کنید.",
    api: {
      method: "GET",
      path: "/api/plan-type",
      auth: "ReadPlan",
      scopes: ["invest__plan_type_read"],
      headers: ["Authorization"],
      query: ["AliasName", "IsActive", "Title", "MinimumAmount"],
      required: [],
      next: "AliasName برگشتی را در فیلد planTypeAliasName خرید قرار دهید.",
      simulate: "plans"
    },
    extra: "سرویس تکمیلی در صورت نیاز کانال: GET /api/plan-type/by-clientid"
  },
  {
    id: "buy",
    title: "ثبت خرید غیرمستقیم",
    badge: "ایجاد سفارش",
    intro: "این سرویس خرید غیرمستقیم است؛ دریافت وجه از مشتری را همین سامانه انجام می‌دهد. در این مرحله هنوز بیمه‌نامه وجود ندارد و پس از دریافت وجه و تکمیل پردازش ساخته می‌شود.",
    notes: [
      "فیلدهای اجباری بدنه: traceId، planTypeAliasName، amount، nationalCode، birthDate، callbackUrl و postalCode.",
      "این‌ها را خودتان از سرویس‌های همین راهنما استعلام کنید و در خرید بگذارید: TraceId از /api/trace/new-id و planTypeAliasName از /api/plan-type. PolicyId را هم بعد از خرید موفق از /api/policy می‌گیرید.",
      "postalCode اجباری است و باید ۱۰ رقم باشد، اما استعلام املاک و اسکان را خودتان نمی‌زنید. مقدار را می‌فرستید و همین سامانه استعلام می‌گیرد. اگر در سامانه ثبت نشده باشد، کد ۱۵۰ برمی‌گردد.",
      "چون دریافت وجه با این سامانه است، در پاسخ معمولاً paymentUrl برمی‌گردد. بعد از پرداخت، وضعیت تراکنش را با استعلام GET /api/order/transaction بررسی کنید."
    ],
    points: [
      ["traceId", "خودتان استعلام می‌کنید"],
      ["planTypeAliasName", "خودتان از فهرست طرح‌ها می‌گیرید"],
      ["amount", "مبلغ خرید"],
      ["nationalCode", "کد ملی مشتری"],
      ["birthDate", "تاریخ تولد"],
      ["callbackUrl", "نشانی بازگشت مشتری"],
      ["postalCode", "اجباری است؛ استعلام املاک و اسکان با همین سامانه است"]
    ],
    errors: [
      ["150", "این کدپستی در سامانه املاک و اسکان ثبت نشده است"],
      ["160", "سرویس استعلام کد پستی در دسترس نیست؛ لطفاً دوباره تلاش کنید"],
      ["قالب", "کدپستی نامعتبر می باشد — مقدار باید دقیقاً ۱۰ رقم باشد"],
      ["خالی", "کد پستی نمیتواند خالی باشد"]
    ],
    api: {
      method: "POST",
      path: "/api/order/buy",
      auth: "Buy + x-agent-id",
      scopes: ["invest__plan_order_buy"],
      headers: ["Authorization", "x-agent-id"],
      required: ["traceId", "planTypeAliasName", "amount", "nationalCode", "birthDate", "callbackUrl", "postalCode"],
      body: true,
      next: "پاسخ ثبت سفارش را در بخش بعد ببینید؛ id و isRepeated را نگه دارید.",
      simulate: "buy"
    }
  },
  {
    id: "buy-direct",
    title: "ثبت خرید مستقیم",
    badge: "ثبت تراکنش ثالث",
    intro: "در خرید مستقیم، شخص ثالث تعامل مالی را انجام می‌دهد و این سامانه فقط تراکنش را ثبت می‌کند. بدنهٔ این سرویس با خرید غیرمستقیم یکسان نیست؛ مبلغ و نشانی بازگشت در اینجا اجباری نیستند.",
    notes: [
      "postalCode را بفرستید. استعلام ثبت‌بودن آن در املاک و اسکان را خودتان انجام نمی‌دهید؛ همین سامانه استعلام می‌گیرد.",
      "TraceId و planTypeAliasName را خودتان از سرویس‌های trace و طرح می‌گیرید. پس از ثبت، وضعیت تراکنش را با GET /api/order/transaction استعلام کنید."
    ],
    errors: [
      ["150", "این کدپستی در سامانه املاک و اسکان ثبت نشده است"],
      ["160", "سرویس استعلام کد پستی در دسترس نیست؛ لطفاً دوباره تلاش کنید"],
      ["قالب", "کدپستی نامعتبر می باشد — مقدار باید دقیقاً ۱۰ رقم باشد"],
      ["خالی", "کد پستی نمیتواند خالی باشد"]
    ],
    api: {
      method: "POST",
      path: "/api/order/buy/direct",
      auth: "DirectBuy + x-agent-id",
      scopes: ["invest__plan_order_buy_direct"],
      headers: ["Authorization", "x-agent-id"],
      required: ["traceId", "planTypeAliasName", "nationalCode", "birthDate"],
      body: true,
      next: "پاسخ ثبت سفارش را در بخش بعد ببینید؛ در خرید مستقیم paymentUrl نیست.",
      simulate: "buyDirect"
    }
  },
  {
    id: "order-response",
    title: "پاسخ ثبت سفارش",
    badge: "Response",
    intro: "پس از ثبت خرید، افزایش، کاهش یا تبدیل، پاسخ موفق معمولاً شناسهٔ سفارش و TraceId را برمی‌گرداند. در مسیر غیرمستقیم ممکن است paymentUrl هم باشد.",
    notes: [
      "isRepeated مشخص می‌کند این پاسخ مربوط به ثبت تازه است یا تکرار همان درخواست با TraceId قبلی.",
      "اگر isRepeated برابر false باشد، سفارش همین الان ساخته شده است.",
      "اگر isRepeated برابر true باشد، سفارشی با همین TraceId از قبل وجود داشته و سفارش جدیدی ساخته نشده است؛ id همان سفارش قبلی است.",
      "برای تلاش مجدد همان درخواست، همین TraceId را بفرستید. اگر TraceId یا مبلغ/نوع سفارش فرق کند، سامانه آن را درخواست دیگری می‌بیند."
    ],
    points: [
      ["id", "شناسهٔ سفارش (OrderId) از نوع UUID"],
      ["traceId", "همان شناسهٔ ردیابی درخواست"],
      ["paymentUrl", "در خرید و افزایش غیرمستقیم؛ نشانی ادامهٔ دریافت وجه"],
      ["isRepeated", "false یعنی ثبت جدید؛ true یعنی تکرار همان TraceId"]
    ],
    samples: [
      {
        title: "اولین ثبت",
        value: {
          isSuccess: true,
          data: {
            id: "8f2a1c6e-4b21-4d90-9c11-2a7f0e6b1d44",
            paymentUrl: "https://ipg.example/pay/8F21A0",
            traceId: 105728,
            isRepeated: false
          }
        }
      },
      {
        title: "تلاش مجدد با همان TraceId",
        value: {
          isSuccess: true,
          data: {
            id: "8f2a1c6e-4b21-4d90-9c11-2a7f0e6b1d44",
            paymentUrl: "",
            traceId: 105728,
            isRepeated: true
          }
        }
      }
    ]
  },
  {
    id: "ids",
    title: "تفاوت OrderId و TraceId و PolicyId",
    badge: "شناسه‌ها",
    intro: "این سه شناسه را با هم جابه‌جا نکنید. هر کدام در زمان متفاوتی ساخته می‌شود و برای کار متفاوتی است.",
    notes: [
      "TraceId را خودتان پیش از ثبت سفارش از GET /api/trace/new-id می‌گیرید. برای ردیابی جریان و جلوگیری از تکرار همان درخواست است. سفارش جدید TraceId جدید می‌خواهد؛ تلاش مجدد همان درخواست همان TraceId قبلی را می‌خواهد.",
      "OrderId بعد از ثبت سفارش ساخته می‌شود و از نوع UUID است. شناسهٔ خود سفارش است و برای GET /api/order/{id} و پیگیری همان درخواست به کار می‌رود.",
      "PolicyId بعد از خرید موفق ساخته می‌شود و شناسهٔ بیمه‌نامه است. در تمام این راهنما PolicyId همان WealthPolicyId است و همه‌جا با همین مقدار کار می‌کنیم؛ افزایش، کاهش و تبدیل روی همین شناسه ثبت می‌شوند.",
      "LifePolicyId شناسهٔ جدا است و در این مسیر استفاده نمی‌شود."
    ],
    points: [
      ["TraceId", "قبل از سفارش — ردیابی و Idempotency"],
      ["OrderId", "بعد از ثبت سفارش — جزئیات همان Order"],
      ["PolicyId", "بعد از خرید موفق — همان WealthPolicyId برای عملیات روی بیمه‌نامه"]
    ]
  },
  {
    id: "orders",
    title: "جست‌وجوی سفارش‌ها",
    badge: "پیگیری",
    intro: "با این سرویس می‌توانید سفارش‌های ثبت‌شده را جست‌وجو کنید. نیازی نیست همهٔ پارامترهای مستندات را یک‌به‌یک به کار ببرید؛ فیلترهای مهم زیر معمولاً کافی هستند.",
    notes: [
      "اگر شناسهٔ سفارش را دارید، همان را بفرستید. در غیر این صورت کد ملی، TraceId یا وضعیت سفارش راهگشاست.",
      "فیلتر WealthPolicyId همان PolicyId است که در بقیهٔ سرویس‌ها می‌فرستید. همه‌جا با WealthPolicyId کار می‌کنیم."
    ],
    api: {
      method: "GET",
      path: "/api/order",
      auth: "ReadOrder",
      scopes: ["invest__plan_order_read"],
      headers: ["Authorization"],
      query: ["Id", "NationalCode", "TraceId", "WealthPolicyId", "LifePolicyId", "Status", "OrderType", "Page", "PageSize"],
      required: [],
      next: "لطفاً OrderId را برای مشاهدهٔ جزئیات همان سفارش بردارید.",
      simulate: "orders"
    }
  },
  {
    id: "status",
    title: "وضعیت سفارش و بیمه‌نامه",
    badge: "تفسیر Status",
    intro: "Status سفارش فقط همین پنج مقدار را دارد. این جدول را کنار GET /api/order بخوانید. وضعیت ۰ نامشخص است و نباید آن را پرداخت‌شده یا انجام‌شده حساب کنید.",
    notes: [
      "۰ نامشخص است. سفارش هنوز در وضعیت قابل اتکا نیست؛ نه پرداخت‌شده است و نه انجام‌شده.",
      "۱ پرداخت نشده است. ۲ یعنی وجه دریافت شده است. ۳ به معنای انجام‌شدن سفارش است. ۴ لغو شده است."
    ],
    statuses: [
      ["0", "نامشخص"],
      ["1", "پرداخت نشده"],
      ["2", "پرداخت شده"],
      ["3", "انجام‌شدن سفارش"],
      ["4", "لغو شده"]
    ]
  },
  {
    id: "order-id",
    title: "جزئیات یک سفارش",
    badge: "سفارش با شناسه",
    intro: "پس از ایجاد سفارش، می‌توانید با شناسهٔ UUID همان سفارش، جزئیات و وضعیت دقیق را مشاهده کنید.",
    notes: [
      "این مرحله حلقهٔ پیگیری شماست: ثبت سفارش، دریافت OrderId، و سپس خواندن جزئیات تا رسیدن به وضعیت مطلوب."
    ],
    api: {
      method: "GET",
      path: "/api/order/{id}",
      auth: "ReadOrder",
      scopes: ["invest__plan_order_read"],
      headers: ["Authorization"],
      pathParams: ["id: UUID"],
      required: ["id"],
      next: "اگر وضعیت انجام‌شده بود، لطفاً سراغ دریافت بیمه‌نامه بروید.",
      simulate: "orderById"
    }
  },
  {
    id: "policy",
    title: "دریافت بیمه‌نامه",
    badge: "پس از خرید موفق",
    intro: "بیمه‌نامه پیش از خرید موفق وجود ندارد. پس از پرداخت یا پردازش و تکمیل سفارش، Policy ساخته می‌شود. PolicyId برگشتی همان WealthPolicyId است و در افزایش، کاهش و تبدیل همین مقدار را می‌فرستید.",
    notes: [
      "خروجی مهم این سرویس شامل شناسهٔ بیمه‌نامه (WealthPolicyId)، نام مستعار طرح و اطلاعات بیمه‌نامه است.",
      "اگر چند بیمه‌نامه برای یک کد ملی وجود داشته باشد، می‌توانید با AliasName نتیجه را محدود کنید."
    ],
    api: {
      method: "GET",
      path: "/api/policy",
      auth: "ReadOrder",
      scopes: ["invest__plan_order_read"],
      headers: ["Authorization"],
      query: ["NationalCode", "AliasName", "IncludeOrganizational", "Page", "PageSize"],
      required: [],
      next: "با PolicyId می‌توانید افزایش، کاهش یا تبدیل ثبت کنید.",
      simulate: "policies"
    }
  },
  {
    id: "increase",
    title: "افزایش غیرمستقیم",
    badge: "روی بیمه‌نامهٔ موجود",
    intro: "افزایش غیرمستقیم روی Policy موجود است و دریافت وجه از مشتری را همین سامانه انجام می‌دهد. برای این عملیات TraceId تازه بگیرید، مگر آن‌که همان درخواست را تکرار می‌کنید.",
    api: {
      method: "POST",
      path: "/api/order/increase",
      auth: "Increase + x-agent-id",
      scopes: ["invest__plan_order_increase"],
      headers: ["Authorization", "x-agent-id"],
      required: ["policyId", "amount", "traceId", "callbackUrl"],
      body: true,
      next: "اگر paymentUrl برگشت، دریافت وجه در مسیر غیرمستقیم ادامه می‌یابد؛ پاسخ را از نظر isRepeated هم بررسی کنید.",
      simulate: "increase"
    }
  },
  {
    id: "increase-direct",
    title: "افزایش مستقیم",
    badge: "ثبت تراکنش ثالث",
    intro: "در افزایش مستقیم، شخص ثالث وجه را دریافت کرده است و اینجا فقط تراکنش ثبت می‌شود. بدنه با افزایش غیرمستقیم فرق دارد و اطلاعات رسید، به‌ویژه شماره و تاریخ رسید، اهمیت دارند.",
    api: {
      method: "POST",
      path: "/api/order/increase/direct",
      auth: "DirectIncrease + x-agent-id",
      scopes: ["invest__plan_order_increase_direct"],
      headers: ["Authorization", "x-agent-id"],
      required: ["policyId", "amount", "traceId", "receiptNumber", "receiptDate"],
      body: true,
      next: "لطفاً سفارش را با سرویس‌های پیگیری Order دنبال کنید.",
      simulate: "increaseDirect"
    }
  },
  {
    id: "iban",
    title: "حساب مقصد کاهش",
    badge: "پیش از کاهش",
    intro: "در کاهش غیرمستقیم، پرداخت وجه به مشتری را همین سامانه انجام می‌دهد؛ به همین دلیل شماره حساب مقصد اهمیت دارد. مقدار bankAccountNumber باید شبای معتبر با الگوی IR و ۲۴ رقم باشد.",
    notes: [
      "اگر شبای فعال مشتری را در اختیار ندارید، می‌توانید از این سرویس کمکی برای مشاهدهٔ شبای فعال استفاده کنید."
    ],
    api: {
      method: "GET",
      path: "/api/order/rent/active-iban",
      auth: "ReadOrder",
      scopes: ["invest__plan_order_read"],
      headers: ["Authorization"],
      query: ["policyId", "aliasName", "nationalCode"],
      required: [],
      next: "لطفاً شبا را در بدنهٔ کاهش قرار دهید.",
      simulate: "iban"
    }
  },
  {
    id: "decrease",
    title: "کاهش غیرمستقیم",
    badge: "روی بیمه‌نامهٔ موجود",
    intro: "کاهش غیرمستقیم روی Policy موجود ثبت می‌شود و پرداخت وجه به مشتری را همین سامانه انجام می‌دهد. سامانه بر اساس Scope توکن تصمیم می‌گیرد آیا تأیید یک‌بارمصرف لازم است یا خیر.",
    notes: [
      "اگر دسترسی Decrease بدون رمز یک‌بارمصرف را داشته باشید، سفارش بدون OTP ادامه می‌یابد؛ در غیر این صورت لازم است مرحلهٔ تأیید را نیز انجام دهید."
    ],
    api: {
      method: "POST",
      path: "/api/order/decrease",
      auth: "Decrease + x-agent-id",
      scopes: ["invest__plan_order_decrease", "invest__plan_order_decrease_otp"],
      headers: ["Authorization", "x-agent-id"],
      required: ["amount", "bankAccountNumber", "policyId", "traceId"],
      body: true,
      next: "اگر سامانه رمز یک‌بارمصرف خواست، لطفاً به مرحلهٔ تأیید بروید.",
      simulate: "decrease"
    }
  },
  {
    id: "otp",
    title: "تأیید رمز یک‌بارمصرف کاهش",
    badge: "DecreaseWithOtp",
    intro: "اگر دسترسی شما کاهش بدون رمز نباشد، سفارش کاهش پس از تأیید رمز یک‌بارمصرف ادامه می‌یابد.",
    notes: [
      "در صورت منقضی شدن رمز، می‌توانید با سرویس ارسال مجدد و کد ملی، رمز تازه دریافت کنید."
    ],
    api: {
      method: "POST",
      path: "/api/order/decrease/verify",
      auth: "DecreaseWithOtp",
      scopes: ["invest__plan_order_decrease_otp"],
      headers: ["Authorization"],
      required: ["orderId", "otp"],
      body: true,
      next: "سرویس ارسال مجدد در صورت نیاز: POST /api/order/decrease/{orderId}/resend-otp",
      simulate: "otp"
    }
  },
  {
    id: "decrease-direct",
    title: "کاهش مستقیم",
    badge: "ثبت تراکنش ثالث",
    intro: "در کاهش مستقیم، شخص ثالث پرداخت وجه را انجام داده است و اینجا فقط تراکنش ثبت می‌شود. بدنه با کاهش غیرمستقیم فرق دارد؛ تاریخ رسید اجباری است و شبا در این مدل جزء فیلدهای لازم نیست.",
    api: {
      method: "POST",
      path: "/api/order/decrease/direct",
      auth: "DirectDecrease + x-agent-id",
      scopes: ["invest__plan_order_decrease_direct"],
      headers: ["Authorization", "x-agent-id"],
      required: ["amount", "policyId", "receiptDate", "traceId"],
      body: true,
      next: "پس از ثبت، دارایی و تراکنش‌ها را دوباره مشاهده کنید تا نتیجه روشن شود.",
      simulate: "decreaseDirect"
    }
  },
  {
    id: "swap",
    title: "تبدیل بیمه‌نامه",
    badge: "دو بیمه‌نامه",
    intro: "در تبدیل، مبلغ از بیمه‌نامهٔ مبدأ به بیمه‌نامهٔ مقصد منتقل می‌شود. در این آموزش سرویس تبدیل بدون کارمزد مطرح نشده است.",
    notes: [
      "مدل ذهنی ساده است: بیمه‌نامهٔ مبدأ، سپس تبدیل، سپس بیمه‌نامهٔ مقصد. هر دو شناسه باید از پیش وجود داشته باشند."
    ],
    api: {
      method: "POST",
      path: "/api/order/swap",
      auth: "Increase + x-agent-id",
      scopes: ["invest__plan_order_increase"],
      headers: ["Authorization", "x-agent-id"],
      required: ["amount", "nationalCode", "sourcePolicyId", "destinationPolicyId", "traceId"],
      body: true,
      next: "برای پیگیری، فهرست تبدیل‌ها را مشاهده کنید.",
      simulate: "swap"
    }
  },
  {
    id: "swap-list",
    title: "پیگیری تبدیل‌ها",
    badge: "گزارش تبدیل",
    intro: "پس از ثبت تبدیل، می‌توانید سفارش‌های تبدیل را با مبدأ، مقصد، کد ملی و وضعیت جست‌وجو کنید.",
    notes: [
      "برای هر عملیات کاملاً جدید، لطفاً دوباره TraceId تازه بگیرید. اگر همین درخواست را تکرار می‌کنید، همان شناسهٔ قبلی کافی است."
    ],
    api: {
      method: "GET",
      path: "/api/order/swap",
      auth: "ReadOrder",
      scopes: ["invest__plan_order_read"],
      headers: ["Authorization"],
      query: ["nationalCode", "sourcePolicyId", "destinationPolicyId", "sourceTraceId", "destinationTraceId", "status", "page"],
      required: [],
      next: "پس از عملیات، می‌توانید مجوزها، سقف، دارایی و تراکنش‌ها را ببینید.",
      simulate: "swapList"
    }
  },
  {
    id: "policy-id",
    title: "مجوزهای یک بیمه‌نامه",
    badge: "گزارش Policy",
    intro: "مجوزهای همان بیمه‌نامه را مشاهده کنید. اگر عملیات روی این قرارداد مجاز نباشد، معمولاً با خطای کسب‌وکاری یا ۴۰۳ روبه‌رو می‌شوید.",
    notes: [
      "چهار فلگ مهم عبارت‌اند از امکان افزایش، امکان کاهش، امکان مبدأ تبدیل و امکان مقصد تبدیل."
    ],
    api: {
      method: "GET",
      path: "/api/policy/{policyId}",
      auth: "ReadOrder",
      scopes: ["invest__plan_order_read"],
      headers: ["Authorization"],
      pathParams: ["policyId"],
      required: ["policyId"],
      next: "سقف روزانه را نیز می‌توانید بررسی کنید.",
      simulate: "policyById"
    }
  },
  {
    id: "limits",
    title: "سقف روزانه",
    badge: "گزارش",
    intro: "این سرویس سقف و ماندهٔ روزانهٔ افزایش و کاهش را نشان می‌دهد. مانده را می‌توانید با مبلغ درخواست خود مقایسه کنید.",
    api: {
      method: "GET",
      path: "/api/policy/{policyId}/daily-limits",
      auth: "ReadOrder",
      scopes: ["invest__plan_order_read"],
      headers: ["Authorization"],
      required: ["policyId"],
      next: "اگر مانده کافی بود، می‌توانید دارایی و مبلغ قابل برداشت را مشاهده کنید.",
      simulate: "limits"
    }
  },
  {
    id: "inquiry",
    title: "استعلام با کد ملی",
    badge: "اگر شناسهٔ سفارش در دسترس نبود",
    intro: "اگر OrderId جلسه را در اختیار ندارید، می‌توانید با کد ملی بیمه‌نامه را استعلام کنید. املای مسیر در همین API به همین شکل است و آگاهانه حفظ شده است.",
    api: {
      method: "GET",
      path: "/api/order/inquiy-policy",
      auth: "ReadOrder",
      scopes: ["invest__plan_order_read"],
      headers: ["Authorization"],
      query: ["nationalCode"],
      required: ["nationalCode"],
      next: "PolicyId برگشتی همان WealthPolicyId است و برای عملیات بعدی استفاده می‌شود.",
      simulate: "inquiry"
    }
  },
  {
    id: "assets",
    title: "دارایی بیمه‌نامه",
    badge: "گزارش",
    intro: "این سرویس تاریخچهٔ ارزش همان بیمه‌نامه را در بازهٔ تاریخ درخواستی برمی‌گرداند. برای فراخوانی آن، سرآیند عامل نیز لازم است.",
    notes: [
      "در خروجی معمولاً ارزش دارایی و مبلغ قابل ابطال همان روز را می‌بینید. لطفاً این مبلغ را با سرویس مبلغ قابل برداشت نیز تطبیق دهید."
    ],
    api: {
      method: "GET",
      path: "/api/policy/{policyId}/history",
      auth: "ReadOrder + x-agent-id",
      scopes: ["invest__plan_order_read"],
      headers: ["Authorization", "x-agent-id"],
      query: ["FromDate", "ToDate"],
      required: ["policyId", "FromDate", "ToDate"],
      next: "اکنون می‌توانید مبلغ قابل برداشت را به‌صورت جداگانه استعلام کنید.",
      simulate: "history"
    }
  },
  {
    id: "revokable",
    title: "مبلغ قابل برداشت",
    badge: "گزارش",
    intro: "مبلغ قابل برداشت را استعلام کنید تا مقدار Decrease با ماندهٔ واقعی بیمه‌نامه هم‌خوان باشد.",
    api: {
      method: "GET",
      path: "/api/order/revokable-amount",
      auth: "ReadOrder + x-agent-id",
      scopes: ["invest__plan_order_read"],
      headers: ["Authorization", "x-agent-id"],
      query: ["policyId", "to"],
      required: ["policyId"],
      next: "با همین مبلغ می‌توانید درخواست کاهش را تنظیم کنید.",
      simulate: "revokable"
    }
  },
  {
    id: "tx-policy",
    title: "تراکنش‌های بیمه‌نامه",
    badge: "گزارش",
    intro: "پس از خرید، افزایش، کاهش یا تبدیل، می‌توانید تاریخچهٔ عملیاتی همان بیمه‌نامه را در این سرویس ببینید.",
    api: {
      method: "GET",
      path: "/api/order/policy/transactions",
      auth: "ReadOrder + x-agent-id",
      scopes: ["invest__plan_order_read"],
      headers: ["Authorization", "x-agent-id"],
      query: ["policyId", "fromDate", "toDate", "page", "pageSize"],
      required: ["policyId"],
      next: "در صورت نیاز، تراکنش افزایش و کاهش از نگاه ULI را نیز مشاهده کنید.",
      simulate: "policyTx"
    }
  },
  {
    id: "tx-uli",
    title: "تراکنش افزایش و کاهش",
    badge: "ULI",
    intro: "این گزارش تراکنش‌های افزایش و کاهش همان بیمه‌نامه را از نگاه سامانهٔ ULI نشان می‌دهد و برای تطبیق با عملیات ثبت‌شده مفید است.",
    api: {
      method: "GET",
      path: "/api/order/increase-decrease/transaction",
      auth: "ReadOrder + x-agent-id",
      scopes: ["invest__plan_order_read"],
      headers: ["Authorization", "x-agent-id"],
      query: ["policyId"],
      required: ["policyId"],
      next: "برای اتصال این رخدادها به سفارش، از فهرست تراکنش سفارش‌ها استفاده کنید.",
      simulate: "uliTx"
    }
  },
  {
    id: "tx-order",
    title: "تراکنش سفارش‌ها",
    badge: "استعلام بعد از پرداخت",
    intro: "بعد از پرداخت، وضعیت تراکنش را با همین سرویس استعلام کنید: GET /api/order/transaction. این Status با وضعیت ۰ تا ۴ سفارش یکی نیست.",
    notes: [
      "در پاسخ این سرویس، وضعیت تراکنش این‌طور خوانده می‌شود: ۱ در حال انجام، ۲ انجام شده، ۳ لغو شده. هر مقدار دیگر نامشخص است.",
      "برای پیدا کردن همان پرداخت، TraceId یا wealthPolicyId یا کد ملی را در Query بفرستید."
    ],
    api: {
      method: "GET",
      path: "/api/order/transaction",
      auth: "ReadOrder",
      scopes: ["invest__plan_order_read"],
      headers: ["Authorization"],
      query: ["nationalCode", "orderType", "status", "wealthPolicyId", "page", "pageSize"],
      required: [],
      next: "مسیر آموزش در اینجا کامل می‌شود. می‌توانید از ابتدا با سفارش تازه‌ای تمرین کنید.",
      simulate: "orderTx"
    }
  }
];

const $ = (id) => document.getElementById(id);

function toast(text) {
  const el = $("toast");
  el.hidden = false;
  el.textContent = text;
  clearTimeout(el._t);
  el._t = setTimeout(() => { el.hidden = true; }, 2200);
}

function pretty(value) {
  const json = JSON.stringify(value, null, 2)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
  return json
    .replace(/"([^"\\]*)"(\s*:)/g, '<span class="hl-key">"$1"</span>$2')
    .replace(/:\s*"([^"\\]*)"/g, ': <span class="hl-str">"$1"</span>')
    .replace(/:\s*(-?\d+(?:\.\d+)?|true|false|null)/g, ': <span class="hl-num">$1</span>');
}

const ART = {
  buy: ["images/buy.png", "خرید"],
  "buy-direct": ["images/buy.png", "خرید مستقیم"],
  increase: ["images/buy.png", "افزایش"],
  "increase-direct": ["images/buy.png", "افزایش مستقیم"],
  decrease: ["images/buy.png", "کاهش"],
  policy: ["images/policy.png", "بیمه‌نامه"],
  "policy-id": ["images/policy.png", "مجوز بیمه‌نامه"],
  assets: ["images/policy.png", "دارایی"],
  swap: ["images/swap.png", "تبدیل"],
  "swap-list": ["images/swap.png", "پیگیری تبدیل"]
};

function currentTrace(forceNew) {
  const retry = $("retryLock")?.checked;
  if (!forceNew && retry && session.lastTraceId) {
    session.traceId = session.lastTraceId;
    return session.traceId;
  }
  if (!forceNew && session.traceId) return session.traceId;
  session.traceId = String(100000 + Math.floor(Math.random() * 899999));
  return session.traceId;
}

function guid() {
  return crypto.randomUUID();
}

function headers() {
  return {
    Authorization: `Bearer ${session.token || "<token>"}`,
    "x-agent-id": session.agentId
  };
}

function bodies() {
  const traceId = Number(session.traceId || 105728);
  const policyId = Number(session.policyId || 88001234);
  return {
    buy: {
      traceId,
      planTypeAliasName: session.alias,
      amount: 50000000,
      nationalCode: session.nationalCode,
      birthDate: "1990-01-01",
      callbackUrl: "https://client.example/callback",
      postalCode: "1234567890"
    },
    buyDirect: {
      traceId,
      planTypeAliasName: session.alias,
      nationalCode: session.nationalCode,
      birthDate: "1990-01-01",
      postalCode: "1234567890"
    },
    increase: {
      policyId,
      amount: 10000000,
      traceId,
      callbackUrl: "https://client.example/callback"
    },
    increaseDirect: {
      policyId,
      amount: 10000000,
      traceId,
      receiptNumber: "R-1403-9182",
      receiptDate: "2026-09-20T10:00:00"
    },
    decrease: {
      amount: 2000000,
      bankAccountNumber: "IR120170000000123456789012",
      policyId,
      traceId
    },
    otp: { orderId: session.orderId || guid(), otp: "147258" },
    decreaseDirect: {
      amount: 2000000,
      policyId,
      receiptDate: "2026-09-20T10:00:00",
      traceId
    },
    swap: {
      amount: 3000000,
      nationalCode: session.nationalCode,
      sourcePolicyId: policyId,
      destinationPolicyId: policyId + 1,
      traceId
    }
  };
}

function simulate(kind) {
  const retry = $("retryLock").checked;
  if (kind === "trace") {
    if (retry && session.lastTraceId) {
      session.traceId = session.lastTraceId;
      return { reused: true, traceId: Number(session.traceId) };
    }
    const id = currentTrace(true);
    session.lastTraceId = id;
    return { isSuccess: true, data: Number(id) };
  }

  const traceId = Number(session.traceId || currentTrace(false));
  if (["buy", "buyDirect", "increase", "increaseDirect", "decrease", "decreaseDirect", "swap"].includes(kind)) {
    const key = `${kind}:${traceId}`;
    if (session.usedTraces.has(key)) {
      session.lastTraceId = String(traceId);
      return {
        isSuccess: true,
        data: {
          id: session.orderId,
          paymentUrl: kind === "buy" || kind === "increase" ? "" : undefined,
          traceId,
          isRepeated: true
        }
      };
    }
    session.usedTraces.add(key);
    session.lastTraceId = String(traceId);
  }

  if (kind === "buy") {
    session.orderId = guid();
    session.paymentUrl = "https://ipg.example/pay/8F21A0";
    return { isSuccess: true, data: { id: session.orderId, paymentUrl: session.paymentUrl, traceId, isRepeated: false } };
  }
  if (kind === "buyDirect") {
    session.orderId = guid();
    session.paymentUrl = "";
    return { isSuccess: true, data: { id: session.orderId, traceId, isRepeated: false } };
  }
  if (kind === "plans") {
    return { isSuccess: true, data: [{ aliasName: "Gold", isActive: true }, { aliasName: "Silver", isActive: true }, { aliasName: "FixedIncome", isActive: true }] };
  }
  if (kind === "orders") {
    return { isSuccess: true, data: [{ id: session.orderId || guid(), traceId, status: 3, orderType: "Buy", wealthPolicyId: null }] };
  }
  if (kind === "orderById") {
    return { isSuccess: true, data: { id: session.orderId || guid(), status: 3, traceId, paymentUrl: session.paymentUrl || null } };
  }
  if (kind === "policies") {
    session.policyId = session.policyId || String(88001234);
    return { isSuccess: true, data: [{ policyId: Number(session.policyId), aliasName: session.alias, nationalCode: session.nationalCode }] };
  }
  if (kind === "policyById") {
    return { isSuccess: true, data: { policyId: Number(session.policyId || 88001234), allowIncrease: true, allowDecrease: true, allowSourceSwap: true, allowDestinationSwap: true, planAliasName: session.alias } };
  }
  if (kind === "limits") {
    return { isSuccess: true, data: { dailyMaximumValue: 200000000, dailyMaximumRemainingValue: 150000000, dailyDecreaseMaximumValue: 50000000, dailyDecreaseMaximumRemainingValue: 48000000 } };
  }
  if (kind === "inquiry") {
    session.policyId = session.policyId || String(88001234);
    return { isSuccess: true, data: { policyId: Number(session.policyId) } };
  }
  if (kind === "history") {
    return { isSuccess: true, data: { result: [{ date: "2026-09-22", value: 51200000, revokableAmount: 49000000 }] } };
  }
  if (kind === "revokable") return { isSuccess: true, data: { revokableAmount: 49000000 } };
  if (kind === "policyTx" || kind === "uliTx" || kind === "orderTx") {
    return { isSuccess: true, data: [{ type: kind === "orderTx" ? "Buy" : "Increase", amount: 10000000, policyId: Number(session.policyId || 88001234) }] };
  }
  if (kind === "increase" || kind === "increaseDirect") {
    session.orderId = guid();
    return { isSuccess: true, data: { id: session.orderId, paymentUrl: kind === "increase" ? "https://ipg.example/pay/INC1" : undefined, traceId, isRepeated: false } };
  }
  if (kind === "iban") return { isSuccess: true, data: { iban: "IR120170000000123456789012" } };
  if (kind === "decrease") {
    session.orderId = guid();
    return { isSuccess: true, data: { id: session.orderId, traceId, isRepeated: false, needsOtp: true } };
  }
  if (kind === "otp") return { isSuccess: true, data: { orderId: session.orderId, status: 3 } };
  if (kind === "decreaseDirect") {
    session.orderId = guid();
    return { isSuccess: true, data: { id: session.orderId, traceId, isRepeated: false } };
  }
  if (kind === "swap") {
    session.orderId = guid();
    return { isSuccess: true, data: { id: session.orderId, sourcePolicyId: Number(session.policyId || 88001234), destinationPolicyId: Number(session.policyId || 88001234) + 1, traceId, isRepeated: false } };
  }
  if (kind === "swapList") {
    return { isSuccess: true, data: [{ sourcePolicyId: Number(session.policyId || 88001234), destinationPolicyId: Number(session.policyId || 88001234) + 1, status: 3 }] };
  }
  return { isSuccess: true, data: {} };
}

function bodyFor(api) {
  const bodyMap = {
    "/api/order/buy": bodies().buy,
    "/api/order/buy/direct": bodies().buyDirect,
    "/api/order/increase": bodies().increase,
    "/api/order/increase/direct": bodies().increaseDirect,
    "/api/order/decrease": bodies().decrease,
    "/api/order/decrease/verify": bodies().otp,
    "/api/order/decrease/direct": bodies().decreaseDirect,
    "/api/order/swap": bodies().swap
  };
  return bodyMap[api.path] || {};
}

function queryValues(api) {
  const values = {
    AliasName: session.alias,
    aliasName: session.alias,
    Id: session.orderId || "8f2a1c6e-4b21-4d90-9c11-2a7f0e6b1d44",
    IncludeOrganizational: false,
    IsActive: true,
    NationalCode: session.nationalCode,
    nationalCode: session.nationalCode,
    OrderType: "Buy",
    orderType: "Buy",
    Page: 1,
    page: 1,
    PageSize: 20,
    pageSize: 20,
    Status: 3,
    status: 3,
    TraceId: session.traceId || "105728",
    WealthPolicyId: session.policyId || "88001234",
    wealthPolicyId: session.policyId || "88001234",
    policyId: session.policyId || "88001234",
    FromDate: "2026-09-01T00:00:00",
    ToDate: "2026-09-23T23:59:59",
    fromDate: "2026-09-01T00:00:00",
    toDate: "2026-09-23T23:59:59",
    to: "2026-09-23T23:59:59",
    sourcePolicyId: session.policyId || "88001234",
    destinationPolicyId: String(Number(session.policyId || 88001234) + 1)
  };
  const result = {};
  (api.query || []).forEach((key) => {
    if (values[key] !== undefined && values[key] !== "") result[key] = values[key];
  });
  return result;
}

function resolvedPath(api) {
  return api.path
    .replace("{id}", session.orderId || "8f2a1c6e-4b21-4d90-9c11-2a7f0e6b1d44")
    .replace("{policyId}", session.policyId || "88001234")
    .replace("{orderId}", session.orderId || "8f2a1c6e-4b21-4d90-9c11-2a7f0e6b1d44");
}

function headerLines(api) {
  const lines = [`Authorization: Bearer ${session.token || "<token>"}`];
  if ((api.headers || []).includes("x-agent-id")) lines.push(`x-agent-id: ${session.agentId}`);
  if (api.body) lines.push("Content-Type: application/json");
  return lines.join("\n");
}

function queryLines(api) {
  const values = queryValues(api);
  const keys = Object.keys(values);
  if (!keys.length && !(api.pathParams || []).length) return "ندارد — پارامتر Query یا Path برای این سرویس لازم نیست.";
  const parts = [];
  (api.pathParams || []).forEach((item) => {
    if (item.startsWith("id")) parts.push(`Path id = ${session.orderId || "8f2a1c6e-4b21-4d90-9c11-2a7f0e6b1d44"}`);
    if (item.startsWith("policyId")) parts.push(`Path policyId = ${session.policyId || "88001234"}`);
  });
  keys.forEach((key) => parts.push(`${key} = ${values[key]}`));
  return parts.join("\n");
}

function queryString(api) {
  const values = queryValues(api);
  const encoded = Object.entries(values)
    .map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(value)}`)
    .join("&");
  return encoded ? `${resolvedPath(api)}?${encoded}` : resolvedPath(api);
}

function pages() {
  return [{ id: "start", title: "شروع" }, ...CHAPTERS.map((c) => ({ id: c.id, title: c.title }))];
}

function renderNav() {
  $("navList").innerHTML = pages().map((c) => `<li><a href="#${c.id}" data-id="${c.id}">${c.title}</a></li>`).join("");
}

function revealNavLink(link) {
  const nav = $("sidenav");
  const list = $("navList");
  if (!link || !nav || !list) return;
  const horizontal = getComputedStyle(list).overflowX === "auto";
  const box = (horizontal ? list : nav).getBoundingClientRect();
  const item = link.getBoundingClientRect();
  if (horizontal) {
    if (item.left < box.left + 12 || item.right > box.right - 12) {
      link.scrollIntoView({ behavior: "smooth", inline: "center", block: "nearest" });
    }
    return;
  }
  if (item.top < box.top + 8 || item.bottom > box.bottom - 8) {
    nav.scrollTop += item.top - box.top - 8;
  }
}

function showPage(id) {
  const list = pages();
  const index = Math.max(0, list.findIndex((page) => page.id === id));
  const page = list[index];
  document.querySelectorAll("[data-page]").forEach((node) => {
    node.hidden = node.dataset.page !== page.id;
  });
  document.querySelectorAll("#navList a").forEach((link) => {
    link.classList.toggle("active", link.dataset.id === page.id);
  });
  $("pageLabel").textContent = `${index + 1} از ${list.length} — ${page.title}`;
  $("prevPage").disabled = index === 0;
  $("nextPage").disabled = index === list.length - 1;
  $("progress").style.width = `${((index + 1) / list.length) * 100}%`;
  revealNavLink(document.querySelector("#navList a.active"));
  if (location.hash !== `#${page.id}`) history.replaceState(null, "", `#${page.id}`);
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function renderFlow(active = -1) {
  $("heroFlow").innerHTML = FLOW.map((name, i) => {
    const step = `<div class="flow-step ${i <= active ? "on" : ""}"><b>${i + 1}</b><span>${name}</span></div>`;
    const link = i < FLOW.length - 1 ? `<span class="flow-link" aria-hidden="true"></span>` : "";
    return step + link;
  }).join("");
}

function codeList(items) {
  if (!items || !items.length) return "—";
  return items.map((item) => `<code dir="ltr">${item}</code>`).join(" ");
}

function renderChapters() {
  $("chapters").innerHTML = CHAPTERS.map((ch) => {
    const api = ch.api;
    return `
      <section class="chapter reveal" id="${ch.id}" data-page="${ch.id}">
        <div class="chapter-head">
          ${ART[ch.id] ? `<figure class="chapter-art"><img src="${ART[ch.id][0]}" alt="${ART[ch.id][1]}"></figure>` : ""}
          <div>
            <p class="eyebrow">${ch.badge}</p>
            <h2>${ch.title}</h2>
            <p>${ch.intro}</p>
            ${(ch.notes || []).map((note) => `<p class="note">${note}</p>`).join("")}
          </div>
          ${api ? `<span class="method ${api.method.toLowerCase()}" dir="ltr">${api.method}</span>` : ""}
        </div>
        ${ch.points ? `<div class="template">${ch.points.map(([k, v]) => `<div><span>${k}</span><p>${v}</p></div>`).join("")}</div>` : ""}
        ${ch.compare ? `<div class="compare">${ch.compare.map(([t, d]) => `<article><h3>${t}</h3><p>${d}</p></article>`).join("")}</div>` : ""}
        ${ch.statuses ? `<div class="status-board">${ch.statuses.map(([n, l]) => `<div class="status-item" data-status="${n}"><strong dir="ltr">${n}</strong>${l}</div>`).join("")}</div>` : ""}
        ${ch.errors ? `<div class="error-board">${ch.errors.map(([n, l]) => `<div class="error-item"><strong dir="ltr">${n}</strong><p>${l}</p></div>`).join("")}</div>` : ""}
        ${ch.samples ? ch.samples.map((sample) => `
          <div class="code-block">
            <div class="code-tools"><span>${sample.title}</span><span>JSON</span></div>
            <pre dir="ltr">${pretty(sample.value)}</pre>
          </div>`).join("") : ""}
        ${api ? `
          <div class="template">
            <div><span>نشانی سرویس</span><p><code dir="ltr">${api.method} ${api.path}</code></p></div>
            ${api.scopes?.length ? `<div><span>Scope</span><p>${codeList(api.scopes)}</p></div>` : ""}
            ${api.headers?.length ? `<div><span>Header</span><p>${codeList(api.headers)}</p></div>` : ""}
            ${(api.query?.length || api.pathParams?.length) ? `<div><span>Query / Path</span><p>${codeList([...(api.query || []), ...(api.pathParams || [])])}</p></div>` : ""}
            ${api.body ? `<div><span>Body</span><p>JSON — فقط فیلدهای بدنه</p></div>` : ""}
            <div><span>گام بعدی پیشنهادی</span><p>${api.next}</p></div>
          </div>
          <div class="request-parts">
            <div class="code-block">
              <div class="code-tools">
                <span>خط درخواست</span>
                <button class="mini-btn" type="button" data-run="${ch.id}">ارسال نمونه</button>
              </div>
              <pre class="req-line" dir="ltr" data-req-line="${ch.id}"></pre>
            </div>
            ${api.headers?.length ? `
            <div class="code-block">
              <div class="code-tools"><span>Header</span><span>در سرآیند HTTP</span></div>
              <p class="part-hint">این مقادیر JSON نیستند؛ هر کدام یک Header جدا است.</p>
              <pre class="req-header" dir="ltr" data-req-header="${ch.id}"></pre>
            </div>` : ""}
            ${(api.query?.length || api.pathParams?.length) ? `
            <div class="code-block">
              <div class="code-tools"><span>Query / Path</span><span>در URL</span></div>
              <p class="part-hint">پارامترهای پرس‌وجو و مسیر را در آدرس بفرستید، نه در JSON.</p>
              <pre class="req-query" dir="ltr" data-req-query="${ch.id}"></pre>
            </div>` : ""}
            ${api.body ? `
            <div class="code-block">
              <div class="code-tools"><span>Request Body</span><span>فقط این بخش JSON است</span></div>
              <p class="part-hint">فقط سرویس‌های ثبت سفارش بدنهٔ JSON دارند.</p>
              <pre class="req-body" dir="ltr" data-req-body="${ch.id}"></pre>
            </div>` : ""}
          </div>
          <div class="code-block">
            <div class="code-tools"><span>نمونه پاسخ</span><span>شناسه‌های مهم در نوار بالای صفحه به‌روز می‌شوند</span></div>
            <pre class="res empty" data-res="${ch.id}">هنوز نمونه‌ای ارسال نشده است. هر زمان آماده بودید، دکمهٔ ارسال نمونه را انتخاب کنید.</pre>
          </div>
        ` : ""}
        ${ch.extra ? `<p class="note">${ch.extra}</p>` : ""}
      </section>
    `;
  }).join("");
}

function paintRequests() {
  CHAPTERS.forEach((ch) => {
    if (!ch.api) return;
    const api = ch.api;
    const line = document.querySelector(`[data-req-line="${ch.id}"]`);
    const header = document.querySelector(`[data-req-header="${ch.id}"]`);
    const query = document.querySelector(`[data-req-query="${ch.id}"]`);
    const body = document.querySelector(`[data-req-body="${ch.id}"]`);
    if (line) line.textContent = `${api.method} ${queryString(api)}`;
    if (header) header.textContent = headerLines(api);
    if (query) query.textContent = queryLines(api);
    if (body) {
      if (api.body) body.innerHTML = pretty(bodyFor(api));
      else body.textContent = "ندارد";
    }
  });
}

function renderSession() {
  $("chipToken").textContent = session.token ? session.token.slice(0, 18) + "…" : "—";
  $("chipAgent").textContent = session.agentId || "—";
  $("chipTrace").textContent = session.traceId || "—";
  $("chipOrder").textContent = session.orderId || "—";
  $("chipPolicy").textContent = session.policyId || "—";
  $("chipAlias").textContent = session.alias || "—";
}

function flash(key) {
  const chip = document.querySelector(`.chip[data-key="${key}"]`);
  if (!chip) return;
  chip.classList.remove("flash");
  void chip.offsetWidth;
  chip.classList.add("flash");
}

function bind() {
  $("tokenInput").addEventListener("input", (e) => { session.token = e.target.value; renderSession(); paintRequests(); });
  $("agentInput").value = session.agentId;
  $("agentInput").addEventListener("input", (e) => { session.agentId = e.target.value; renderSession(); paintRequests(); });
  $("nationalInput").addEventListener("input", (e) => { session.nationalCode = e.target.value; paintRequests(); });
  $("aliasInput").addEventListener("change", (e) => { session.alias = e.target.value; renderSession(); paintRequests(); });
  $("newTraceBtn").addEventListener("click", () => {
    $("retryLock").checked = false;
    const res = simulate("trace");
    renderSession();
    flash("traceId");
    paintRequests();
    toast(`شناسه ردیابی جدید شما: ${res.data || res.traceId}`);
  });
  $("resetSession").addEventListener("click", () => {
    session.token = "";
    session.traceId = "";
    session.lastTraceId = "";
    session.orderId = "";
    session.policyId = "";
    session.paymentUrl = "";
    session.usedTraces.clear();
    $("tokenInput").value = "";
    renderSession();
    paintRequests();
  });
  $("retryLock").addEventListener("change", () => paintRequests());

  document.addEventListener("click", async (e) => {
    const btn = e.target.closest("[data-run]");
    if (!btn || btn.disabled) return;
    const id = btn.dataset.run;
    const ch = CHAPTERS.find((c) => c.id === id);
    const box = document.querySelector(`[data-res="${id}"]`);
    if (!box || !ch?.api) return;
    btn.disabled = true;
    box.classList.remove("empty");
    box.setAttribute("dir", "ltr");
    box.textContent = "sending sample...";
    try {
      await wait(450);
      const res = simulate(ch.api.simulate);
      box.innerHTML = pretty(res);
      if (session.traceId) flash("traceId");
      if (session.orderId) flash("orderId");
      if (session.policyId) flash("policyId");
      renderSession();
      paintRequests();
      if (id === "status" || id === "order-id" || id === "orders") activateStatus("3");
    } finally {
      btn.disabled = false;
    }
  });

  $("navSearch").addEventListener("input", (e) => {
    const q = e.target.value.trim();
    document.querySelectorAll("#navList a").forEach((a) => {
      a.parentElement.hidden = q && !a.textContent.includes(q);
    });
  });

  document.querySelector("#navList").addEventListener("click", (e) => {
    const link = e.target.closest("a[data-id]");
    if (!link) return;
    e.preventDefault();
    showPage(link.dataset.id);
  });
  $("prevPage").addEventListener("click", () => {
    const list = pages();
    const index = list.findIndex((page) => page.id === location.hash.slice(1));
    if (index > 0) showPage(list[index - 1].id);
  });
  $("nextPage").addEventListener("click", () => {
    const list = pages();
    const index = list.findIndex((page) => page.id === location.hash.slice(1));
    if (index >= 0 && index < list.length - 1) showPage(list[index + 1].id);
  });
  addEventListener("hashchange", () => showPage(location.hash.slice(1) || "start"));
}

function activateStatus(n) {
  document.querySelectorAll(".status-item").forEach((el) => el.classList.toggle("active", el.dataset.status === n));
}

function wait(ms) { return new Promise((r) => setTimeout(r, ms)); }

function startAurora() {
  const canvas = $("aurora");
  const ctx = canvas.getContext("2d");
  const dots = Array.from({ length: 60 }, () => ({
    x: Math.random(),
    y: Math.random(),
    r: Math.random() * 1.6 + 0.3,
    s: Math.random() * 0.15 + 0.03
  }));
  function resize() {
    canvas.width = innerWidth;
    canvas.height = innerHeight;
  }
  function tick() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    dots.forEach((d) => {
      d.y -= d.s / 100;
      if (d.y < 0) d.y = 1;
      ctx.beginPath();
      ctx.fillStyle = "rgba(232,195,106,0.28)";
      ctx.arc(d.x * canvas.width, d.y * canvas.height, d.r, 0, Math.PI * 2);
      ctx.fill();
    });
    requestAnimationFrame(tick);
  }
  resize();
  addEventListener("resize", resize);
  tick();
}

renderNav();
renderFlow(FLOW.length - 1);
renderChapters();
renderSession();
paintRequests();
bind();
showPage(location.hash.slice(1) || "start");
startAurora();
activateStatus("0");
