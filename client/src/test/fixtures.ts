import type { Asset, Holding, Me, Pocket, Transaction, Wallet } from "@/lib/api/types";

/** Answers of the public API as a new customer gets them; override what a test is about. */
export const ME: Me = {
  id: "11111111-1111-4111-8111-111111111111",
  phone: "+989121234567",
  fullName: null,
  kycLevel: 0,
};

const asset = (
  id: string,
  kind: string,
  shortName: string,
  unit: string,
  decimals: number,
): Asset => ({
  id,
  kind,
  product: "kif",
  name: shortName,
  shortName,
  unit,
  decimals,
  countsInTotal: true,
  status: "live",
  statusNote: null,
  rules: {
    transferable: true,
    withdrawable: id === "rial",
    convertTo: [],
    lockDays: 0,
    minKyc: 1,
    noWithdrawReason: null,
  },
});

export const ASSETS: Asset[] = [
  asset("rial", "rial", "ریال", "ریال", 0),
  asset("usd", "usd", "دلار", "دلار", 2),
  asset("gold", "gold", "طلا", "گرم", 3),
  asset("btc", "crypto", "BTC", "BTC", 8),
];

export const pocket = (over: Partial<Pocket> = {}): Pocket => ({
  id: "aaaaaaaa-0000-4000-8000-000000000001",
  kind: "system",
  code: "main",
  product: "kif",
  name: "کیف اصلی",
  color: "lapis",
  icon: "cash",
  goalMinor: null,
  lockedUntil: null,
  createdAt: "2026-12-01T08:00:00.000Z",
  valueMinor: "0",
  complete: true,
  allowedActions: [],
  ...over,
});

export const GOAL = pocket({
  id: "aaaaaaaa-0000-4000-8000-000000000002",
  kind: "goal",
  code: null,
  name: "سفر",
  color: "firoozeh",
  icon: "plane",
  goalMinor: "5000000",
  allowedActions: [{ action: "lock", allowed: true, reason: null }],
});

export const holding = (over: Partial<Holding> = {}): Holding => ({
  id: "bbbbbbbb-0000-4000-8000-000000000001",
  pocketId: pocket().id,
  assetId: "rial",
  state: "free",
  amountMinor: "1000",
  unlockAt: null,
  valueMinor: "1000",
  allowedActions: [],
  ...over,
});

export const emptyWallet: Wallet = {
  totals: {
    assetId: "rial",
    totalMinor: "0",
    withdrawableMinor: "0",
    givingMinor: "0",
    complete: true,
  },
  holdings: [],
};

export const transaction = (over: Partial<Transaction> = {}): Transaction => ({
  ref: "KF-7H2K9QXM4B",
  type: "topup",
  createdAt: "2026-12-01T08:00:00.000Z",
  entries: [{ pocketId: pocket().id, assetId: "rial", state: "free", amountMinor: "2500000" }],
  ...over,
});
