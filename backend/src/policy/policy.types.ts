import type { ProblemCode } from "../platform/errors/codes";

export type ProductId = "kif" | "amian" | "qatreh" | "gold";
export type BalanceState = "free" | "blocked" | "locked" | "pending" | "pledged" | "claimable";
export type MigrationStage = "done" | "unmoved" | "moving";

/**
 * What a customer is trying to do. Ported from the client's `check()` (FRONTEND_AUDIT_PLAN.md section 1b):
 * `topup`...`gift` are the operations the demo checked, `gift_redeem`, `schedule_run` and `split` are the ones
 * it never checked, and `lock_pocket` / `edit_pocket` are the pocket actions the wallet API offers.
 */
export type PolicyOp =
  | "topup"
  | "withdraw"
  | "move"
  | "convert"
  | "trade"
  | "gold"
  | "invest"
  | "give"
  | "pay"
  | "gift"
  | "gift_redeem"
  | "schedule_run"
  | "split"
  | "lock_pocket"
  | "edit_pocket";

/** Operations that only shuffle the customer's own money: they do not count against the daily limits. */
export const LIMIT_EXEMPT_OPS: readonly PolicyOp[] = [
  "move",
  "split",
  "lock_pocket",
  "edit_pocket",
];
/** The operation types whose rows in `operations` count towards the daily withdrawal limit. */
export const WITHDRAW_OP: PolicyOp = "withdraw";

export interface AssetPolicy {
  id: string;
  kind: string;
  product: ProductId;
  /** False for charity and waqf tokens: held, but not part of the wallet total. */
  countsInTotal: boolean;
  rules: {
    transferable: boolean;
    withdrawable: boolean;
    convertTo: readonly string[];
    lockDays: number;
    minKyc: number;
    noWithdrawReason: string | null;
  };
}

export interface PocketPolicy {
  kind: "system" | "goal" | "org";
  lockedUntil: Date | null;
}

/** Everything the rules read. It is loaded server-side (`PolicyService.loadContext`); nothing comes from the client. */
export interface PolicyContext {
  now: Date;
  migrationStage: MigrationStage;
  accountStatus: "active" | "suspended" | "closed";
  /** Products with an outage flag raised (`feature_flags`, key `<product>.down`). */
  productOutages: ReadonlySet<ProductId>;
  kycLevel: number;
  /** Rial minor units. `perTxMinor` null means no per-transaction cap. */
  limits: { perTxMinor: bigint | null; dailyTxMinor: bigint; dailyWithdrawMinor: bigint };
  /** Used so far in the current Tehran day, in rial minor units. */
  usedToday: { txMinor: bigint; withdrawMinor: bigint };
  /** The customer's live bank accounts. Only accounts whose owner matched the verified name exist. */
  bankAccountIds: ReadonlySet<string>;
  pockets: ReadonlyMap<string, PocketPolicy>;
  assets: ReadonlyMap<string, AssetPolicy>;
}

export interface HoldingRef {
  pocketId: string;
  assetId: string;
  state: BalanceState;
  /** What the holding has right now, in the asset's minor units. */
  availableMinor: bigint;
  /** When a locked holding unlocks, if it has a date. */
  unlockAt?: Date | null;
}

export interface PolicyIntent {
  op: PolicyOp;
  /** The asset acted on. For a holding it is the holding's asset. */
  assetId: string;
  /** In the asset's minor units. Left out when only asking "may I at all?" (it then probes with one unit). */
  amountMinor?: bigint;
  /** The rial value, for the daily limits. Defaults to `amountMinor` for rial; for other assets it comes from a quote. */
  amountRialMinor?: bigint;
  holding?: HoldingRef;
  /** The source pocket when there is no holding (pocket-level questions). */
  pocketId?: string;
  bankAccountId?: string;
  /** The asset a conversion produces. */
  targetAssetId?: string;
}

/** Codes `evaluate` can answer with; all exist in `platform/errors/codes.ts`. */
export type PolicyCode = Extract<
  ProblemCode,
  | "ACCOUNT_READ_ONLY"
  | "ACCOUNT_SUSPENDED"
  | "PRODUCT_UNAVAILABLE"
  | "FUNDS_FROZEN"
  | "POCKET_LOCKED"
  | "KYC_REQUIRED"
  | "BANK_UNVERIFIED"
  | "DAILY_LIMIT"
  | "ASSET_RULE"
  | "INSUFFICIENT_FUNDS"
>;

export type PolicyResult =
  { ok: true } | { ok: false; code: PolicyCode; params: Record<string, unknown> };
