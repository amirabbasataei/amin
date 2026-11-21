import type { Asset, KycLevel, WalletState } from "./types";

const day = 864e5;
const ago = (d: number, h = 0) => new Date(Date.now() - d * day - h * 36e5).toISOString();
const ahead = (d: number) => new Date(Date.now() + d * day).toISOString();

/** همه‌ی قیمت‌ها، کارمزدها و سقف‌ها نمونه‌اند؛ در PRD هنوز تعیین نشده‌اند */
export const ASSETS: Asset[] = [
  {
    id: "rial", name: "ریال", short: "ریال", kind: "rial", product: "kif", unit: "ریال", decimals: 0, priceRial: 1,
    valuation: "مبلغ اسمی", countsInTotal: true, status: "live",
    rules: { transferable: true, withdrawable: true, convertTo: ["usd", "gold", "btc", "eth", "usdt", "ton"], lockDays: 0, minKyc: 1, feePct: 0 },
  },
  {
    id: "usd", name: "دلار", short: "دلار", kind: "usd", product: "kif", unit: "دلار", decimals: 2, priceRial: 1_100_000,
    valuation: "نرخ نمونه", countsInTotal: true, status: "live", statusNote: "نرخ و مجوز نگهداری دلار هنوز تعیین نشده",
    rules: { transferable: true, withdrawable: false, convertTo: ["rial", "gold", "usdt"], lockDays: 0, minKyc: 2, feePct: 0.3, noWithdrawReason: "دلار به حساب بانکی برداشت نمی‌شود؛ ابتدا آن را به ریال تبدیل کنید." },
  },
  {
    id: "amn-solar", name: "توکن بهره‌برداری نیروگاه خورشیدی", short: "نیروگاه خورشیدی", kind: "amian", product: "amian",
    unit: "توکن", decimals: 2, priceRial: 1_000_000, valuation: "قیمت خرید اولیه؛ این توکن بازار معامله ندارد",
    countsInTotal: true, status: "live",
    rules: {
      transferable: true, withdrawable: false, convertTo: [], lockDays: 180, minKyc: 2, feePct: 0.5,
      noWithdrawReason: "توکن بهره‌برداری تا پایان دوره‌ی قفل قابل برداشت نیست.",
    },
  },
  {
    id: "amn-debt", name: "توکن بدهی کارخانه‌ی لبنیات", short: "کارخانه‌ی لبنیات", kind: "amian", product: "amian",
    unit: "توکن", decimals: 2, priceRial: 1_050_000, valuation: "اصل به‌علاوه‌ی سود محقق‌شده تا امروز",
    countsInTotal: true, status: "live",
    rules: {
      transferable: true, withdrawable: false, convertTo: ["rial"], lockDays: 90, minKyc: 2, feePct: 0.5,
      noWithdrawReason: "توکن بدهی فقط پس از سررسید به ریال تبدیل می‌شود.",
    },
  },
  {
    id: "qtr-charity", name: "توکن کمک کریمان", short: "کمک", kind: "qatreh", product: "qatreh", unit: "سهم", decimals: 0,
    priceRial: 100_000, valuation: "کمک، دارایی قابل‌برداشت نیست", countsInTotal: false, status: "live",
    rules: {
      transferable: false, withdrawable: false, convertTo: [], lockDays: 0, minKyc: 1, feePct: 1,
      noWithdrawReason: "کمک به طرح خیریه قابل برداشت نیست.",
    },
  },
  {
    id: "qtr-waqf", name: "توکن وقف کریمان", short: "وقف", kind: "qatreh", product: "qatreh", unit: "سهم", decimals: 0,
    priceRial: 1_000_000, valuation: "وقف، دارایی قابل‌برداشت نیست", countsInTotal: false, status: "live",
    rules: {
      transferable: false, withdrawable: false, convertTo: [], lockDays: 0, minKyc: 2, feePct: 1,
      noWithdrawReason: "مال وقف‌شده قابل برداشت یا انتقال نیست.",
    },
  },
  {
    id: "gold", name: "طلای آب‌شده", short: "طلا", kind: "gold", product: "gold", unit: "گرم", decimals: 3, priceRial: 100_000_000,
    valuation: "نرخ لحظه‌ای خرید", countsInTotal: true, status: "live",
    statusNote: "منبع و پشتوانه‌ی طلا هنوز قطعی نشده",
    rules: { transferable: true, withdrawable: false, convertTo: ["rial", "usd"], lockDays: 0, minKyc: 2, feePct: 0.7,
      noWithdrawReason: "طلا تحویل فیزیکی ندارد؛ ابتدا آن را به ریال تبدیل کنید." },
  },
  ...([
    ["fund-gold", "واحد صندوق طلا", "صندوق طلا", 85_000],
    ["fund-fixed", "واحد صندوق درآمد ثابت", "درآمد ثابت", 21_000],
    ["fund-infl", "واحد صندوق محافظت از تورم", "محافظت از تورم", 52_000],
  ] as const).map(([id, name, short, nav]): Asset => ({
    id, name, short, kind: "fund", product: "kif", unit: "واحد", decimals: 0, priceRial: nav,
    valuation: "NAV ابطال نمونه", countsInTotal: true, status: "live", statusNote: "صندوق هنوز راه‌اندازی نشده؛ اعداد نمونه‌اند",
    rules: { transferable: false, withdrawable: false, convertTo: ["rial"], lockDays: 0, minKyc: 2, feePct: 0.2, noWithdrawReason: "واحد صندوق با ابطال به ریال تبدیل می‌شود." },
  })),
  ...([
    ["btc", "بیت‌کوین", "BTC", 104_500_000_000, 8],
    ["eth", "اتریوم", "ETH", 3_850_000_000, 6],
    ["usdt", "تتر", "USDT", 1_100_000, 2],
    ["ton", "تون‌کوین", "TON", 6_050_000, 2],
  ] as const).map(([id, name, short, price, dec]): Asset => ({
    id, name, short, kind: "crypto", product: "kif", unit: short, decimals: dec, priceRial: price,
    valuation: "نرخ نمونه", countsInTotal: true, status: "live", statusNote: "رمزارز در PRD خارج از محدوده است؛ نرخ‌ها نمونه‌اند",
    rules: { transferable: true, withdrawable: false, convertTo: ["rial", "usdt", "btc", "eth", "ton", "usd"], lockDays: 0, minKyc: 2, feePct: 0.5, noWithdrawReason: "رمزارز به کیف خارجی برداشت نمی‌شود؛ ابتدا آن را به ریال تبدیل کنید." },
  })),
  {
    id: "fund-generic", name: "واحد صندوق", short: "صندوق", kind: "fund", product: "kif", unit: "واحد", decimals: 0, priceRial: 0,
    valuation: "NAV صندوق", countsInTotal: true, status: "soon", statusNote: "با راه‌اندازی هر صندوق",
    rules: { transferable: false, withdrawable: false, convertTo: [], lockDays: 0, minKyc: 2, feePct: 0 },
  },
  {
    id: "collateral", name: "توکن وثیقه", short: "وثیقه", kind: "collateral", product: "kif", unit: "توکن", decimals: 0, priceRial: 0,
    valuation: "ارزش وثیقه‌ای", countsInTotal: false, status: "soon", statusNote: "با راه‌اندازی محصول وثیقه",
    rules: { transferable: false, withdrawable: false, convertTo: [], lockDays: 0, minKyc: 3, feePct: 0 },
  },
];

export const asset = (id: string) => ASSETS.find((a) => a.id === id) ?? ASSETS[0];

export const LIMITS: Record<KycLevel, { tx: number; withdraw: number; label: string; needs: string; eta: string }> = {
  1: { tx: 50_000_000, withdraw: 20_000_000, label: "پایه", needs: "شماره‌ی موبایل و کد ملی", eta: "همین حالا" },
  2: { tx: 500_000_000, withdraw: 200_000_000, label: "میانی", needs: "تطبیق چهره و کارت ملی", eta: "حدود ۵ دقیقه" },
  3: { tx: 5_000_000_000, withdraw: 2_000_000_000, label: "کامل", needs: "مدرک نشانی و تأیید کارشناس", eta: "حداکثر یک روز کاری" },
};

export const WITHDRAW_FEE = 50_000;
export const CONVERT_FEE_PCT = 0.3;

/** نشانی سایت محصولات؛ نشانی امیان را با نشانی واقعی جایگزین کنید */
export const PRODUCT_SITES: Record<string, string> = {
  amian: process.env.NEXT_PUBLIC_AMIAN_URL ?? "https://amian.ir",
  qatreh: process.env.NEXT_PUBLIC_KARIMAN_URL ?? "http://localhost:3000",
};

export const MERCHANTS = [{ id: "m1", name: "کافه‌ی نمونه" }, { id: "m2", name: "سوپرمارکت نمونه" }];

export const PROJECTS = [
  { id: "p1", name: "نیروگاه خورشیدی", assetId: "amn-solar", org: "شرکت نمونه انرژی", yieldNote: "سود پیش‌بینی‌شده: ۲۸٪ سالانه؛ تضمینی نیست" },
  { id: "p2", name: "کارخانه‌ی لبنیات", assetId: "amn-debt", org: "شرکت نمونه غذا", yieldNote: "سود قراردادی: ۳۰٪ سالانه، بازپرداخت سه‌ماهه" },
];

export const PLANS = [
  { id: "school", name: "ساخت مدرسه‌ی روستایی", org: "خیریه‌ی نمونه‌ی مهر", need: 12_000_000_000, raised: 7_450_000_000, verified: true },
  { id: "water", name: "آبرسانی به چهار روستا", org: "بنیاد نمونه‌ی آب", need: 3_500_000_000, raised: 3_020_000_000, verified: true },
];

export function seedState(): WalletState {
  return {
    version: 10,
    signedIn: false,
    userName: "سارا احمدی",
    userId: "KF-40718",
    kyc: 2,
    usedToday: { tx: 30_000_000, withdraw: 0 },
    pockets: [
      { id: "main", name: "کیف اصلی", type: "system", product: "kif", color: "lapis", icon: "cash", chainAddresses: [] },
      { id: "amian", name: "جمع‌سپاری امیان", type: "system", product: "amian", color: "plum", icon: "trend", chainAddresses: [] },
      { id: "qatreh", name: "کریمان", type: "system", product: "qatreh", color: "kariman", icon: "kariman", chainAddresses: [] },
      { id: "fgold", name: "صندوق طلا", type: "system", product: "kif", color: "saffron", icon: "gold", chainAddresses: [] },
      { id: "ffixed", name: "صندوق درآمد ثابت", type: "system", product: "kif", color: "pistachio", icon: "bond", chainAddresses: [] },
      { id: "finfl", name: "صندوق محافظت از تورم", type: "system", product: "kif", color: "anar", icon: "shield", chainAddresses: [] },
      { id: "monthly", name: "خرج‌های ماهانه", type: "goal", product: "kif", color: "firoozeh", icon: "calendar", goalRial: 25_000_000, chainAddresses: [] },
      { id: "emergency", name: "روز مبادا", type: "goal", product: "kif", color: "slate", icon: "umbrella", goalRial: 300_000_000, chainAddresses: [] },
    ],
    holdings: [
      { id: "h1", pocketId: "main", assetId: "rial", state: "free", amount: 48_500_000 },
      { id: "h2", pocketId: "main", assetId: "rial", state: "pending", amount: 5_000_000, note: "شارژ درگاه، منتظر تأیید بانک" },
      { id: "h0", pocketId: "main", assetId: "usd", state: "free", amount: 300 },
      { id: "h8", pocketId: "main", assetId: "gold", state: "free", amount: 2.75 },
      { id: "c1", pocketId: "main", assetId: "btc", state: "free", amount: 0.0012 },
      { id: "c2", pocketId: "main", assetId: "eth", state: "free", amount: 0.03 },
      { id: "c3", pocketId: "main", assetId: "usdt", state: "free", amount: 120 },
      { id: "c4", pocketId: "main", assetId: "ton", state: "free", amount: 20 },
      { id: "h3", pocketId: "amian", assetId: "amn-solar", state: "locked", amount: 145, unlockAt: ahead(112), note: "دوره‌ی قفل نیروگاه خورشیدی" },
      { id: "h4", pocketId: "amian", assetId: "amn-debt", state: "free", amount: 40 },
      { id: "h5", pocketId: "amian", assetId: "rial", state: "claimable", amount: 6_235_000, note: "سود دوره‌ی پاییز نیروگاه خورشیدی" },
      { id: "h6", pocketId: "qatreh", assetId: "qtr-waqf", state: "free", amount: 12 },
      { id: "h7", pocketId: "qatreh", assetId: "qtr-charity", state: "free", amount: 35 },
      { id: "f1", pocketId: "fgold", assetId: "fund-gold", state: "free", amount: 1_200 },
      { id: "f2", pocketId: "ffixed", assetId: "fund-fixed", state: "free", amount: 5_000 },
      { id: "f3", pocketId: "finfl", assetId: "fund-infl", state: "free", amount: 800 },
      { id: "h11", pocketId: "monthly", assetId: "rial", state: "free", amount: 18_000_000 },
      { id: "h9", pocketId: "emergency", assetId: "rial", state: "free", amount: 30_000_000 },
    ],
    txs: [
      { id: "t1", ref: "KF-8841207", type: "profit", title: "سود نیروگاه خورشیدی", detail: "دوره‌ی پاییز", sign: 1, amount: 6_235_000, assetId: "rial", fee: 0, status: "done", at: ago(0, 3), product: "amian", pocketName: "جمع‌سپاری امیان", calc: "۱۴۵ توکن × ۴۳٬۰۰۰ ریال سود هر توکن در این دوره" },
      { id: "t2", ref: "KF-8841031", type: "topup", title: "شارژ با درگاه", sign: 1, amount: 5_000_000, assetId: "rial", fee: 0, status: "pending", at: ago(0, 5), product: "kif", pocketName: "کیف اصلی" },
      { id: "t3", ref: "KF-8830944", type: "waqf", title: "وقف برای مدرسه‌ی روستایی", sign: -1, amount: 12_000_000, assetId: "rial", fee: 120_000, net: 11_880_000, status: "done", at: ago(3), product: "qatreh", pocketName: "کریمان" },
      { id: "t4", ref: "KF-8820113", type: "gold_buy", title: "خرید ۲٫۷۵ گرم طلا", sign: -1, amount: 275_000_000, assetId: "rial", fee: 1_925_000, status: "done", at: ago(9), product: "gold", pocketName: "کیف اصلی", rel: "gold", relAmount: 2.75 },
      { id: "t8", ref: "KF-8815520", type: "convert", title: "خرید دلار", sign: -1, amount: 330_000_000, assetId: "rial", fee: 990_000, status: "done", at: ago(11), product: "kif", pocketName: "کیف اصلی", rel: "usd", relAmount: 300 },
      { id: "t9", ref: "KF-8814402", type: "convert", title: "خرید تتر", sign: -1, amount: 132_000_000, assetId: "rial", fee: 396_000, status: "done", at: ago(12), product: "kif", pocketName: "کیف اصلی", rel: "usdt", relAmount: 120 },
      { id: "t10", ref: "KF-8813377", type: "convert", title: "خرید بیت‌کوین", sign: -1, amount: 125_400_000, assetId: "rial", fee: 627_000, status: "done", at: ago(13), product: "kif", pocketName: "کیف اصلی", rel: "btc", relAmount: 0.0012 },
      { id: "t11", ref: "KF-8813108", type: "convert", title: "خرید اتریوم", sign: -1, amount: 115_500_000, assetId: "rial", fee: 577_500, status: "done", at: ago(13), product: "kif", pocketName: "کیف اصلی", rel: "eth", relAmount: 0.03 },
      { id: "t12", ref: "KF-8812950", type: "convert", title: "خرید تون‌کوین", sign: -1, amount: 121_000_000, assetId: "rial", fee: 605_000, status: "done", at: ago(15), product: "kif", pocketName: "کیف اصلی", rel: "ton", relAmount: 20 },
      { id: "t13", ref: "KF-8811004", type: "convert", title: "خرید واحد صندوق طلا", sign: -1, amount: 102_000_000, assetId: "rial", fee: 204_000, status: "done", at: ago(18), product: "kif", pocketName: "صندوق طلا", pockets: ["کیف اصلی", "صندوق طلا"], rel: "fund-gold", relAmount: 1200 },
      { id: "t14", ref: "KF-8810877", type: "move", title: "واریز به روز مبادا", sign: 0, amount: 30_000_000, assetId: "rial", fee: 0, status: "done", at: ago(19), product: "kif", pocketName: "روز مبادا", pockets: ["کیف اصلی", "روز مبادا"] },
      { id: "t15", ref: "KF-8810460", type: "move", title: "واریز به خرج‌های ماهانه", sign: 0, amount: 18_000_000, assetId: "rial", fee: 0, status: "done", at: ago(20), product: "kif", pocketName: "خرج‌های ماهانه", pockets: ["کیف اصلی", "خرج‌های ماهانه"] },
      { id: "t5", ref: "KF-8810562", type: "withdraw", title: "برداشت به بانک نمونه", sign: -1, amount: 40_000_000, assetId: "rial", fee: 50_000, status: "returned", at: ago(14), product: "kif", pocketName: "کیف اصلی", detail: "برداشت ناموفق؛ مبلغ به حساب شما برگشت" },
      { id: "t6", ref: "KF-8800218", type: "invest", title: "سرمایه‌گذاری در کارخانه‌ی لبنیات", sign: -1, amount: 40_000_000, assetId: "rial", fee: 200_000, status: "done", at: ago(21), product: "amian", pocketName: "جمع‌سپاری امیان", ruleNote: "دوره‌ی قفل: ۹۰ روز" },
      { id: "t7", ref: "AM-5520091", type: "invest", title: "سرمایه‌گذاری در نیروگاه خورشیدی", detail: "سابقه‌ی حساب قبلی", sign: -1, amount: 145_000_000, assetId: "rial", fee: 725_000, status: "done", at: ago(68), product: "amian", pocketName: "جمع‌سپاری امیان", ruleNote: "دوره‌ی قفل: ۱۸۰ روز" },
    ],
    banks: [
      { id: "b1", bank: "بانک نمونه", iban: "IR06 0170 0000 0012 3456 7890 01", owner: "سارا احمدی", verified: true },
      { id: "b2", bank: "بانک آزمایشی", iban: "IR58 0540 0000 0098 7654 3210 12", owner: "سارا احمدی", verified: false },
    ],
    notices: [
      { id: "n0", title: "۳ روز دیگر ۲٬۰۰۰٬۰۰۰ ریال پرداخت می‌شود", body: "نذر ماهانه برای مدرسه‌ی روستایی. اگر نمی‌خواهید، متوقفش کنید.", at: ago(0, 1), read: false, href: "/auto" },
      { id: "n1", title: "سود نیروگاه خورشیدی آماده‌ی برداشت است", body: "۶٬۲۳۵٬۰۰۰ ریال در جیب جمع‌سپاری امیان نشسته است.", at: ago(0, 3), read: false, href: "/activity/t1" },
      { id: "n2", title: "شارژ شما منتظر تأیید بانک است", body: "معمولاً تا ۱۵ دقیقه روشن می‌شود. نیازی به پرداخت دوباره نیست.", at: ago(0, 5), read: false, href: "/activity/t2" },
      { id: "n3", title: "گزارش جدید مدرسه‌ی روستایی منتشر شد", body: "دیوارچینی طبقه‌ی اول تمام شد.", at: ago(2), read: true, href: "/give" },
    ],
    migration: "done",
    scenario: { gateway: "ok", bounceWithdraw: false, frozen: false, amianDown: false, qatrehDown: false },
    approvals: [
      { id: "a1", title: "اصلاح مغایرت درگاه", detail: "ثبت ۵٬۰۰۰٬۰۰۰ ریال برای KF-8841031", maker: "نگار کریمی، مالی", status: "waiting" },
      { id: "a2", title: "تغییر کارمزد برداشت", detail: "از ۵۰٬۰۰۰ به ۶۰٬۰۰۰ ریال", maker: "علی رضایی، مدیریت", status: "waiting" },
    ],
    disputes: [],
    usedKeys: [],
    roundUp: { on: true, step: 100_000, pocketId: "emergency" },
    split: { on: false, parts: [{ pocketId: "monthly", pct: 20 }, { pocketId: "emergency", pct: 10 }] },
    schedules: [
      { id: "s1", kind: "pocket", title: "پس‌انداز ماهانه برای روز مبادا", amount: 5_000_000, every: "month", pocketId: "emergency", next: ahead(6), paused: false },
      { id: "s2", kind: "payment", title: "نذر ماهانه برای مدرسه‌ی روستایی", amount: 2_000_000, every: "month", planId: "school", next: ahead(3), paused: false },
    ],
    gifts: [],
    passkeyId: null,
  };
}
