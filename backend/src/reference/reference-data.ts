/**
 * Reference data for a fresh database, translated from the client demo's `lib/seed.ts` (ASSETS, LIMITS,
 * WITHDRAW_FEE, CONVERT_FEE_PCT) in Phase 5. **Every number here is a placeholder**: the PRD has not set
 * them. They are stored with `placeholder = true`, and the real values go in as new rows with a later
 * `effective_from` (through maker-checker once the admin exists), never by editing these.
 *
 * Amounts are rial/asset minor units written as decimal strings (the demo's rial amounts have 0 decimals).
 */

export type AssetKind =
  "rial" | "usd" | "amian" | "qatreh" | "gold" | "fund" | "crypto" | "collateral" | "stable";
export type ProductId = "kif" | "amian" | "qatreh" | "gold";

export interface AssetSeed {
  id: string;
  kind: AssetKind;
  product: ProductId;
  name: string;
  shortName: string;
  unit: string;
  decimals: number;
  countsInTotal: boolean;
  status: "live" | "soon";
  statusNote?: string;
  rules: {
    transferable: boolean;
    withdrawable: boolean;
    convertTo: string[];
    lockDays: number;
    minKyc: 1 | 2 | 3;
    noWithdrawReason?: string;
  };
  /** Percentage fee in basis points (demo `feePct` * 100); 0 means no fee row. */
  feeBp: number;
}

/** The baseline version of the placeholder rows. Real values must use a later date. */
export const BASELINE_EFFECTIVE_FROM = "2026-01-01T00:00:00.000Z";

const fund = (id: string, name: string, shortName: string): AssetSeed => ({
  id,
  kind: "fund",
  product: "kif",
  name,
  shortName,
  unit: "واحد",
  decimals: 0,
  countsInTotal: true,
  status: "live",
  statusNote: "صندوق هنوز راه‌اندازی نشده؛ اعداد نمونه‌اند",
  rules: {
    transferable: false,
    withdrawable: false,
    convertTo: ["rial"],
    lockDays: 0,
    minKyc: 2,
    noWithdrawReason: "واحد صندوق با ابطال به ریال تبدیل می‌شود.",
  },
  feeBp: 20,
});

const crypto = (id: string, name: string, shortName: string, decimals: number): AssetSeed => ({
  id,
  kind: "crypto",
  product: "kif",
  name,
  shortName,
  unit: shortName,
  decimals,
  countsInTotal: true,
  status: "live",
  statusNote: "رمزارز در PRD خارج از محدوده است؛ نرخ‌ها نمونه‌اند",
  rules: {
    transferable: true,
    withdrawable: false,
    convertTo: ["rial", "usdt", "btc", "eth", "ton", "usd"],
    lockDays: 0,
    minKyc: 2,
    noWithdrawReason: "رمزارز به کیف خارجی برداشت نمی‌شود؛ ابتدا آن را به ریال تبدیل کنید.",
  },
  feeBp: 50,
});

export const ASSET_SEEDS: AssetSeed[] = [
  {
    id: "rial",
    kind: "rial",
    product: "kif",
    name: "ریال",
    shortName: "ریال",
    unit: "ریال",
    decimals: 0,
    countsInTotal: true,
    status: "live",
    rules: {
      transferable: true,
      withdrawable: true,
      convertTo: ["usd", "gold", "btc", "eth", "usdt", "ton"],
      lockDays: 0,
      minKyc: 1,
    },
    feeBp: 0,
  },
  {
    id: "usd",
    kind: "usd",
    product: "kif",
    name: "دلار",
    shortName: "دلار",
    unit: "دلار",
    decimals: 2,
    countsInTotal: true,
    status: "live",
    statusNote: "نرخ و مجوز نگهداری دلار هنوز تعیین نشده",
    rules: {
      transferable: true,
      withdrawable: false,
      convertTo: ["rial", "gold", "usdt"],
      lockDays: 0,
      minKyc: 2,
      noWithdrawReason: "دلار به حساب بانکی برداشت نمی‌شود؛ ابتدا آن را به ریال تبدیل کنید.",
    },
    feeBp: 30,
  },
  {
    id: "amn-solar",
    kind: "amian",
    product: "amian",
    name: "توکن بهره‌برداری نیروگاه خورشیدی",
    shortName: "نیروگاه خورشیدی",
    unit: "توکن",
    decimals: 2,
    countsInTotal: true,
    status: "live",
    rules: {
      transferable: true,
      withdrawable: false,
      convertTo: [],
      lockDays: 180,
      minKyc: 2,
      noWithdrawReason: "توکن بهره‌برداری تا پایان دوره‌ی قفل قابل برداشت نیست.",
    },
    feeBp: 50,
  },
  {
    id: "amn-debt",
    kind: "amian",
    product: "amian",
    name: "توکن بدهی کارخانه‌ی لبنیات",
    shortName: "کارخانه‌ی لبنیات",
    unit: "توکن",
    decimals: 2,
    countsInTotal: true,
    status: "live",
    rules: {
      transferable: true,
      withdrawable: false,
      convertTo: ["rial"],
      lockDays: 90,
      minKyc: 2,
      noWithdrawReason: "توکن بدهی فقط پس از سررسید به ریال تبدیل می‌شود.",
    },
    feeBp: 50,
  },
  {
    id: "qtr-charity",
    kind: "qatreh",
    product: "qatreh",
    name: "توکن کمک کریمان",
    shortName: "کمک",
    unit: "سهم",
    decimals: 0,
    countsInTotal: false,
    status: "live",
    rules: {
      transferable: false,
      withdrawable: false,
      convertTo: [],
      lockDays: 0,
      minKyc: 1,
      noWithdrawReason: "کمک به طرح خیریه قابل برداشت نیست.",
    },
    feeBp: 100,
  },
  {
    id: "qtr-waqf",
    kind: "qatreh",
    product: "qatreh",
    name: "توکن وقف کریمان",
    shortName: "وقف",
    unit: "سهم",
    decimals: 0,
    countsInTotal: false,
    status: "live",
    rules: {
      transferable: false,
      withdrawable: false,
      convertTo: [],
      lockDays: 0,
      minKyc: 2,
      noWithdrawReason: "مال وقف‌شده قابل برداشت یا انتقال نیست.",
    },
    feeBp: 100,
  },
  {
    id: "gold",
    kind: "gold",
    product: "gold",
    name: "طلای آب‌شده",
    shortName: "طلا",
    unit: "گرم",
    decimals: 3,
    countsInTotal: true,
    status: "live",
    statusNote: "منبع و پشتوانه‌ی طلا هنوز قطعی نشده",
    rules: {
      transferable: true,
      withdrawable: false,
      convertTo: ["rial", "usd"],
      lockDays: 0,
      minKyc: 2,
      noWithdrawReason: "طلا تحویل فیزیکی ندارد؛ ابتدا آن را به ریال تبدیل کنید.",
    },
    feeBp: 70,
  },
  fund("fund-gold", "واحد صندوق طلا", "صندوق طلا"),
  fund("fund-fixed", "واحد صندوق درآمد ثابت", "درآمد ثابت"),
  fund("fund-infl", "واحد صندوق محافظت از تورم", "محافظت از تورم"),
  // ETH precision: the demo used 6 digits; the real chain uses 18. Confirm before real custody (open question).
  crypto("btc", "بیت‌کوین", "BTC", 8),
  crypto("eth", "اتریوم", "ETH", 6),
  crypto("usdt", "تتر", "USDT", 2),
  crypto("ton", "تون‌کوین", "TON", 2),
  {
    id: "fund-generic",
    kind: "fund",
    product: "kif",
    name: "واحد صندوق",
    shortName: "صندوق",
    unit: "واحد",
    decimals: 0,
    countsInTotal: true,
    status: "soon",
    statusNote: "با راه‌اندازی هر صندوق",
    rules: { transferable: false, withdrawable: false, convertTo: [], lockDays: 0, minKyc: 2 },
    feeBp: 0,
  },
  {
    id: "collateral",
    kind: "collateral",
    product: "kif",
    name: "توکن وثیقه",
    shortName: "وثیقه",
    unit: "توکن",
    decimals: 0,
    countsInTotal: false,
    status: "soon",
    statusNote: "با راه‌اندازی محصول وثیقه",
    rules: { transferable: false, withdrawable: false, convertTo: [], lockDays: 0, minKyc: 3 },
    feeBp: 0,
  },
];

/** Demo `LIMITS`: `tx` is a daily transaction limit, `withdraw` a daily withdrawal limit (rial). */
export const KYC_LIMIT_SEEDS = [
  { level: 1, dailyTxMinor: "50000000", dailyWithdrawMinor: "20000000" },
  { level: 2, dailyTxMinor: "500000000", dailyWithdrawMinor: "200000000" },
  { level: 3, dailyTxMinor: "5000000000", dailyWithdrawMinor: "2000000000" },
] as const;

/**
 * Fees that are not a per-asset percentage. The demo charged 0.3% on conversions while the asset
 * rules say 0.5% (FRONTEND_AUDIT_PLAN.md); the server must pick one, so it is a single explicit row.
 */
export const EXTRA_FEE_SEEDS = [
  { operation: "withdraw", assetId: "rial", pctBp: 0, fixedMinor: "50000" },
  { operation: "convert", assetId: null, pctBp: 30, fixedMinor: "0" },
] as const;

/** Name of each platform pocket, the assets it holds, and whether its accounts may go negative. */
export interface SystemAccountSeed {
  code: string;
  assets: string[];
  /** Counterparties to the outside world (PSP, bank, treasury) mirror customer balances and go negative. */
  allowNegative: boolean;
}

export function systemAccountSeeds(
  assets: readonly AssetSeed[] = ASSET_SEEDS,
): SystemAccountSeed[] {
  const live = assets.filter((a) => a.status === "live");
  const ids = (pick: (a: AssetSeed) => boolean) => live.filter(pick).map((a) => a.id);
  return [
    { code: "psp_clearing", assets: ["rial"], allowNegative: true },
    { code: "bank_settlement", assets: ["rial"], allowNegative: true },
    { code: "payout_in_flight", assets: ["rial"], allowNegative: false },
    { code: "fee_revenue", assets: ids(() => true), allowNegative: false },
    {
      code: "fx_treasury",
      assets: ids((a) => ["rial", "usd", "gold", "crypto", "stable"].includes(a.kind)),
      allowNegative: true,
    },
    { code: "gold_custody", assets: ["gold"], allowNegative: true },
    ...live
      .filter((a) => a.kind === "fund")
      .map((a) => ({ code: `fund_custody:${a.id}`, assets: [a.id], allowNegative: true })),
    {
      code: "amian_escrow",
      assets: ["rial", ...ids((a) => a.kind === "amian")],
      allowNegative: true,
    },
    {
      code: "kariman_payable",
      assets: ["rial", ...ids((a) => a.kind === "qatreh")],
      allowNegative: false,
    },
    {
      code: "gift_liability",
      assets: ids((a) => a.rules.transferable),
      allowNegative: false,
    },
    { code: "suspense", assets: ids(() => true), allowNegative: true },
    { code: "migration_opening", assets: ids(() => true), allowNegative: true },
  ];
}
