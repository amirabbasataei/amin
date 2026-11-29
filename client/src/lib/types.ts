/**
 * مدل دامنه‌ی امین، مطابق PRD.
 * نکته‌ی آمادگی بلاکچین: شناسه‌ی دارایی‌ها به شبکه وابسته نیست و هر جیب می‌تواند
 * بعداً به آدرس بلاکچینی نگاشت شود (chainAddresses).
 */
export type ProductId = "kif" | "amian" | "qatreh" | "gold";
export type AssetKind =
  "rial" | "usd" | "amian" | "qatreh" | "gold" | "fund" | "crypto" | "collateral" | "stable";
export type BalanceState = "free" | "blocked" | "locked" | "pending" | "pledged" | "claimable";
export type PocketType = "system" | "goal" | "org";
export type KycLevel = 1 | 2 | 3;

export interface AssetRules {
  transferable: boolean;
  withdrawable: boolean;
  convertTo: string[];
  lockDays: number;
  minKyc: KycLevel;
  feePct: number;
  noWithdrawReason?: string;
}

export interface Asset {
  id: string;
  name: string;
  short: string;
  kind: AssetKind;
  product: ProductId;
  unit: string;
  decimals: number;
  priceRial: number;
  valuation: string;
  countsInTotal: boolean;
  /** live: فعال، soon: فقط در مدل، با راه‌اندازی محصول فعال می‌شود */
  status: "live" | "soon";
  statusNote?: string;
  rules: AssetRules;
}

export interface Pocket {
  id: string;
  name: string;
  type: PocketType;
  product: ProductId;
  note?: string;
  goalRial?: number;
  color: string;
  lockedUntil?: string;
  icon: string;
  chainAddresses: string[];
}

export interface Holding {
  id: string;
  pocketId: string;
  assetId: string;
  state: BalanceState;
  amount: number;
  unlockAt?: string;
  note?: string;
}

export type TxType =
  | "topup"
  | "withdraw"
  | "invest"
  | "donate"
  | "waqf"
  | "profit"
  | "move"
  | "convert"
  | "gold_buy"
  | "gold_sell"
  | "migration"
  | "refund"
  | "qr"
  | "gift";
export type TxStatus = "done" | "pending" | "failed" | "returned";

export interface Tx {
  id: string;
  ref: string;
  type: TxType;
  title: string;
  detail?: string;
  /** علامت جهت: مثبت ورود به امین، منفی خروج، صفر جابه‌جایی داخلی */
  sign: 1 | -1 | 0;
  amount: number;
  assetId: string;
  fee: number;
  net?: number;
  status: TxStatus;
  at: string;
  product: ProductId;
  pocketName: string;
  ruleNote?: string;
  calc?: string;
  byMember?: string;
  /** دارایی طرف دیگر معامله، مثلاً طلای خریده‌شده با ریال */
  rel?: string;
  relAmount?: number;
  /** جیب‌های درگیر در تراکنش */
  pockets?: string[];
}

export interface BankAccount {
  id: string;
  bank: string;
  iban: string;
  owner: string;
  verified: boolean;
}

export interface Notice {
  id: string;
  title: string;
  body: string;
  at: string;
  read: boolean;
  href?: string;
}

export type MigrationStage =
  "intro" | "linked" | "display" | "scheduled" | "moving" | "rolledback" | "verify" | "done";

export interface Scenario {
  gateway: "ok" | "pending" | "fail";
  bounceWithdraw: boolean;
  frozen: boolean;
  amianDown: boolean;
  qatrehDown: boolean;
}

export interface Approval {
  id: string;
  title: string;
  detail: string;
  maker: string;
  checker?: string;
  status: "waiting" | "approved" | "rejected";
}

export interface Schedule {
  id: string;
  kind: "pocket" | "payment";
  title: string;
  amount: number;
  every: "week" | "month";
  pocketId?: string;
  planId?: string;
  next: string;
  paused: boolean;
}

export interface Gift {
  id: string;
  code: string;
  amount: number;
  assetId: string;
  to: string;
  message: string;
  color: string;
  redeemed: boolean;
  at: string;
}

export interface WalletState {
  version: number;
  signedIn: boolean;
  userName: string;
  userId: string;
  kyc: KycLevel;
  usedToday: { tx: number; withdraw: number };
  pockets: Pocket[];
  holdings: Holding[];
  txs: Tx[];
  banks: BankAccount[];
  notices: Notice[];
  migration: MigrationStage;
  scenario: Scenario;
  approvals: Approval[];
  disputes: { id: string; subject: string; at: string; status: string }[];
  usedKeys: string[];
  roundUp: { on: boolean; step: number; pocketId: string };
  split: { on: boolean; parts: { pocketId: string; pct: number }[] };
  schedules: Schedule[];
  gifts: Gift[];
  passkeyId: string | null;
}
