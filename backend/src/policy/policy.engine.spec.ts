import { holdingActions, pocketActions } from "./allowed-actions";
import { evaluate } from "./policy.engine";
import type {
  AssetPolicy,
  HoldingRef,
  PolicyCode,
  PolicyContext,
  PolicyIntent,
} from "./policy.types";

const NOW = new Date("2026-06-01T08:00:00.000Z");
const FUTURE = new Date("2026-07-01T00:00:00.000Z");
const PAST = new Date("2026-05-01T00:00:00.000Z");

const asset = (
  id: string,
  over: {
    product?: AssetPolicy["product"];
    countsInTotal?: boolean;
    rules?: Partial<AssetPolicy["rules"]>;
  } = {},
): AssetPolicy => ({
  id,
  kind: id,
  product: over.product ?? "kif",
  countsInTotal: over.countsInTotal ?? true,
  rules: {
    transferable: true,
    withdrawable: false,
    convertTo: ["rial"],
    lockDays: 0,
    minKyc: 1,
    noWithdrawReason: null,
    ...over.rules,
  },
});

const ASSETS = [
  asset("rial", { rules: { withdrawable: true, convertTo: ["usd", "gold"], minKyc: 1 } }),
  asset("usd", { rules: { minKyc: 2, convertTo: ["rial"] } }),
  asset("gold", { rules: { minKyc: 2, convertTo: ["rial", "usd"] } }),
  asset("amn-solar", {
    product: "amian",
    rules: { convertTo: [], minKyc: 2, noWithdrawReason: "locked until the end of the period" },
  }),
  asset("qtr-waqf", {
    product: "qatreh",
    countsInTotal: false,
    rules: { transferable: false, convertTo: [], minKyc: 2, noWithdrawReason: "waqf cannot move" },
  }),
];

function ctxWith(over: Partial<PolicyContext> = {}): PolicyContext {
  return {
    now: NOW,
    migrationStage: "done",
    accountStatus: "active",
    productOutages: new Set(),
    kycLevel: 2,
    limits: { perTxMinor: null, dailyTxMinor: 500_000_000n, dailyWithdrawMinor: 200_000_000n },
    usedToday: { txMinor: 0n, withdrawMinor: 0n },
    bankAccountIds: new Set(["bank-1"]),
    pockets: new Map([
      ["main", { kind: "system", lockedUntil: null }],
      ["goal", { kind: "goal", lockedUntil: null }],
      ["locked-goal", { kind: "goal", lockedUntil: FUTURE }],
      ["expired-goal", { kind: "goal", lockedUntil: PAST }],
    ]),
    assets: new Map(ASSETS.map((a) => [a.id, a])),
    ...over,
  };
}

const holding = (over: Partial<HoldingRef> = {}): HoldingRef => ({
  pocketId: "main",
  assetId: "rial",
  state: "free",
  availableMinor: 10_000_000n,
  ...over,
});

interface Case {
  name: string;
  ctx?: Partial<PolicyContext>;
  intent: PolicyIntent;
  /** Undefined = allowed. */
  code?: PolicyCode;
  params?: Record<string, unknown>;
}

const move = (over: Partial<PolicyIntent> = {}): PolicyIntent => ({
  op: "move",
  assetId: "rial",
  amountMinor: 1_000n,
  holding: holding(),
  ...over,
});

const CASES: Case[] = [
  // ---- migration (audit :74-77) ------------------------------------------------------------------
  {
    name: "migration moving is read-only",
    ctx: { migrationStage: "moving" },
    intent: move(),
    code: "ACCOUNT_READ_ONLY",
    params: { stage: "moving" },
  },
  {
    name: "migration unmoved is read-only",
    ctx: { migrationStage: "unmoved" },
    intent: move(),
    code: "ACCOUNT_READ_ONLY",
    params: { stage: "unmoved" },
  },
  { name: "migration done is allowed", intent: move() },
  {
    name: "a suspended account is refused",
    ctx: { accountStatus: "suspended" },
    intent: move(),
    code: "ACCOUNT_SUSPENDED",
  },
  {
    name: "a closed account is refused",
    ctx: { accountStatus: "closed" },
    intent: move(),
    code: "ACCOUNT_SUSPENDED",
  },
  {
    name: "migration is checked before suspension",
    ctx: { migrationStage: "moving", accountStatus: "suspended" },
    intent: move(),
    code: "ACCOUNT_READ_ONLY",
    params: { stage: "moving" },
  },
  {
    name: "an unknown asset is refused, never read as rial",
    intent: { op: "topup", assetId: "nope", amountMinor: 1n },
    code: "ASSET_RULE",
    params: { reason: "unknown_asset" },
  },

  // ---- product outage (:78-79) -------------------------------------------------------------------
  {
    name: "an Amian outage blocks Amian tokens",
    ctx: { productOutages: new Set(["amian"]) },
    intent: move({ assetId: "amn-solar", holding: holding({ assetId: "amn-solar" }) }),
    code: "PRODUCT_UNAVAILABLE",
    params: { product: "amian" },
  },
  {
    name: "an Amian outage leaves rial alone",
    ctx: { productOutages: new Set(["amian"]) },
    intent: move(),
  },
  {
    name: "a Qatreh outage blocks a gift redemption of its token",
    ctx: { productOutages: new Set(["qatreh"]) },
    intent: { op: "gift_redeem", assetId: "qtr-waqf", amountMinor: 1n },
    code: "PRODUCT_UNAVAILABLE",
    params: { product: "qatreh" },
  },

  // ---- frozen funds (:80-83) ---------------------------------------------------------------------
  {
    name: "a frozen holding is refused",
    intent: move({ holding: holding({ state: "blocked" }) }),
    code: "FUNDS_FROZEN",
  },
  {
    name: "a frozen holding is refused for withdrawal too",
    intent: {
      op: "withdraw",
      assetId: "rial",
      amountMinor: 1n,
      bankAccountId: "bank-1",
      holding: holding({ state: "blocked" }),
    },
    code: "FUNDS_FROZEN",
  },

  // ---- pocket lock (:84-87), on the server clock -------------------------------------------------
  {
    name: "a locked pocket rejects a move",
    intent: move({ holding: holding({ pocketId: "locked-goal" }) }),
    code: "POCKET_LOCKED",
    params: { until: FUTURE.toISOString() },
  },
  {
    name: "a lock that has ended no longer blocks",
    intent: move({ holding: holding({ pocketId: "expired-goal" }) }),
  },
  {
    name: "the lock is judged at the context's now, not another clock",
    ctx: { now: new Date("2026-08-01T00:00:00.000Z") },
    intent: move({ holding: holding({ pocketId: "locked-goal" }) }),
  },
  {
    name: "a pocket-level question honours the lock without a holding",
    intent: { op: "move", assetId: "rial", pocketId: "locked-goal" },
    code: "POCKET_LOCKED",
    params: { until: FUTURE.toISOString() },
  },
  {
    name: "a locked pocket blocks a payment from it",
    intent: {
      op: "pay",
      assetId: "rial",
      amountMinor: 1n,
      holding: holding({ pocketId: "locked-goal" }),
    },
    code: "POCKET_LOCKED",
    params: { until: FUTURE.toISOString() },
  },

  // ---- KYC (:88-89) ------------------------------------------------------------------------------
  {
    name: "an asset above the customer's level needs KYC",
    ctx: { kycLevel: 1 },
    intent: {
      op: "convert",
      assetId: "usd",
      amountMinor: 1n,
      holding: holding({ assetId: "usd" }),
    },
    code: "KYC_REQUIRED",
    params: { required: 2, current: 1 },
  },
  {
    name: "level 0 cannot even top up rial",
    ctx: { kycLevel: 0, limits: { perTxMinor: 0n, dailyTxMinor: 0n, dailyWithdrawMinor: 0n } },
    intent: { op: "topup", assetId: "rial", amountMinor: 1n },
    code: "KYC_REQUIRED",
    params: { required: 1, current: 0 },
  },

  // ---- withdraw: bank, limit (:93-105) -----------------------------------------------------------
  {
    name: "a withdrawal to an unknown or foreign bank account is refused",
    intent: {
      op: "withdraw",
      assetId: "rial",
      amountMinor: 1n,
      bankAccountId: "someone-elses",
      holding: holding(),
    },
    code: "BANK_UNVERIFIED",
  },
  {
    name: "a withdrawal question with no bank account at all is refused",
    ctx: { bankAccountIds: new Set() },
    intent: { op: "withdraw", assetId: "rial", holding: holding() },
    code: "BANK_UNVERIFIED",
  },
  {
    name: "a withdrawal to a verified account within the limit is allowed",
    intent: {
      op: "withdraw",
      assetId: "rial",
      amountMinor: 1_000n,
      bankAccountId: "bank-1",
      holding: holding(),
    },
  },
  {
    name: "the daily withdrawal limit counts what was used today",
    ctx: { usedToday: { txMinor: 0n, withdrawMinor: 150_000_000n } },
    intent: {
      op: "withdraw",
      assetId: "rial",
      amountMinor: 60_000_000n,
      bankAccountId: "bank-1",
      holding: holding({ availableMinor: 900_000_000n }),
    },
    code: "DAILY_LIMIT",
    params: { scope: "withdraw", left: "50000000", kyc: 2 },
  },
  {
    name: "exactly the remaining withdrawal limit is allowed",
    ctx: { usedToday: { txMinor: 0n, withdrawMinor: 150_000_000n } },
    intent: {
      op: "withdraw",
      assetId: "rial",
      amountMinor: 50_000_000n,
      bankAccountId: "bank-1",
      holding: holding({ availableMinor: 900_000_000n }),
    },
  },
  {
    name: "a withdrawal does not use up the transaction limit",
    ctx: { usedToday: { txMinor: 500_000_000n, withdrawMinor: 0n } },
    intent: {
      op: "withdraw",
      assetId: "rial",
      amountMinor: 1_000n,
      bankAccountId: "bank-1",
      holding: holding(),
    },
  },
  {
    name: "an asset that cannot be withdrawn is refused with its reason",
    intent: {
      op: "withdraw",
      assetId: "usd",
      amountMinor: 1n,
      bankAccountId: "bank-1",
      holding: holding({ assetId: "usd" }),
    },
    code: "ASSET_RULE",
    params: { reason: "not_withdrawable", detail: null },
  },

  // ---- daily transaction limit (:107-112) and the per-transaction cap ----------------------------
  {
    name: "a top-up above the daily transaction limit is refused",
    ctx: { usedToday: { txMinor: 450_000_000n, withdrawMinor: 0n } },
    intent: { op: "topup", assetId: "rial", amountMinor: 60_000_000n },
    code: "DAILY_LIMIT",
    params: { scope: "tx", left: "50000000", kyc: 2 },
  },
  {
    name: "the limit left never goes below zero",
    ctx: { usedToday: { txMinor: 600_000_000n, withdrawMinor: 0n } },
    intent: { op: "topup", assetId: "rial", amountMinor: 1n },
    code: "DAILY_LIMIT",
    params: { scope: "tx", left: "0", kyc: 2 },
  },
  {
    name: "a per-transaction cap is enforced",
    ctx: {
      limits: {
        perTxMinor: 1_000_000n,
        dailyTxMinor: 500_000_000n,
        dailyWithdrawMinor: 200_000_000n,
      },
    },
    intent: { op: "pay", assetId: "rial", amountMinor: 1_000_001n, holding: holding() },
    code: "DAILY_LIMIT",
    params: { scope: "per_tx", left: "1000000", kyc: 2 },
  },
  {
    name: "a move never counts against the limits",
    ctx: { usedToday: { txMinor: 500_000_000n, withdrawMinor: 200_000_000n } },
    intent: move({ amountMinor: 5_000_000n }),
  },
  {
    name: "a conversion counts against the daily limit by its rial value (the demo skipped this)",
    ctx: { usedToday: { txMinor: 499_000_000n, withdrawMinor: 0n } },
    intent: {
      op: "convert",
      assetId: "usd",
      amountMinor: 10n,
      amountRialMinor: 5_000_000n,
      holding: holding({ assetId: "usd" }),
    },
    code: "DAILY_LIMIT",
    params: { scope: "tx", left: "1000000", kyc: 2 },
  },
  {
    name: "a conversion with an exhausted limit is refused even without an amount",
    ctx: { usedToday: { txMinor: 500_000_000n, withdrawMinor: 0n } },
    intent: { op: "convert", assetId: "usd", holding: holding({ assetId: "usd" }) },
    code: "DAILY_LIMIT",
    params: { scope: "tx", left: "0", kyc: 2 },
  },

  // ---- move rules (:107-112) ---------------------------------------------------------------------
  {
    name: "a non-transferable asset cannot be moved",
    intent: move({ assetId: "qtr-waqf", holding: holding({ assetId: "qtr-waqf" }) }),
    code: "ASSET_RULE",
    params: { reason: "not_transferable", detail: "waqf cannot move" },
  },
  {
    name: "a pending holding cannot be moved",
    intent: move({ holding: holding({ state: "pending" }) }),
    code: "ASSET_RULE",
    params: { reason: "settling" },
  },
  {
    name: "a pledged holding cannot be moved",
    intent: move({ holding: holding({ state: "pledged" }) }),
    code: "ASSET_RULE",
    params: { reason: "settling" },
  },
  {
    name: "a locked position can be moved (the lock travels with it)",
    intent: move({
      assetId: "amn-solar",
      holding: holding({ assetId: "amn-solar", state: "locked" }),
    }),
  },

  // ---- convert rules -----------------------------------------------------------------------------
  {
    name: "an asset with no conversions says why",
    intent: {
      op: "convert",
      assetId: "amn-solar",
      amountMinor: 1n,
      holding: holding({ assetId: "amn-solar", state: "free", unlockAt: FUTURE }),
    },
    code: "ASSET_RULE",
    params: {
      reason: "not_convertible",
      detail: "locked until the end of the period",
      unlockAt: FUTURE.toISOString(),
    },
  },
  {
    name: "a locked holding cannot be converted",
    intent: {
      op: "convert",
      assetId: "usd",
      amountMinor: 1n,
      holding: holding({ assetId: "usd", state: "locked", unlockAt: FUTURE }),
    },
    code: "ASSET_RULE",
    params: { reason: "locked", unlockAt: FUTURE.toISOString() },
  },
  {
    name: "a conversion to a pair the rules do not list is refused",
    intent: {
      op: "convert",
      assetId: "usd",
      amountMinor: 1n,
      targetAssetId: "gold",
      holding: holding({ assetId: "usd" }),
    },
    code: "ASSET_RULE",
    params: { reason: "convert_target", target: "gold" },
  },
  {
    name: "a conversion to a listed pair is allowed",
    intent: {
      op: "convert",
      assetId: "usd",
      amountMinor: 1n,
      targetAssetId: "rial",
      holding: holding({ assetId: "usd" }),
    },
  },

  // ---- funds (:113-114) --------------------------------------------------------------------------
  {
    name: "more than the holding has is refused with what is available",
    intent: move({ amountMinor: 10_000_001n }),
    code: "INSUFFICIENT_FUNDS",
    params: { available: "10000000" },
  },
  { name: "exactly the holding is allowed", intent: move({ amountMinor: 10_000_000n }) },
  {
    name: "an empty holding fails the probe",
    intent: { op: "move", assetId: "rial", holding: holding({ availableMinor: 0n }) },
    code: "INSUFFICIENT_FUNDS",
    params: { available: "0" },
  },

  // ---- operations the client never checked: schedule, split, gift redeem -------------------------
  {
    name: "a schedule run is limit-checked",
    ctx: { usedToday: { txMinor: 500_000_000n, withdrawMinor: 0n } },
    intent: { op: "schedule_run", assetId: "rial", amountMinor: 1n, holding: holding() },
    code: "DAILY_LIMIT",
    params: { scope: "tx", left: "0", kyc: 2 },
  },
  {
    name: "a schedule run checks funds",
    intent: { op: "schedule_run", assetId: "rial", amountMinor: 20_000_000n, holding: holding() },
    code: "INSUFFICIENT_FUNDS",
    params: { available: "10000000" },
  },
  {
    name: "a schedule cannot spend from a locked pocket",
    intent: {
      op: "schedule_run",
      assetId: "rial",
      amountMinor: 1n,
      holding: holding({ pocketId: "locked-goal" }),
    },
    code: "POCKET_LOCKED",
    params: { until: FUTURE.toISOString() },
  },
  {
    name: "a schedule cannot spend a locked position",
    intent: {
      op: "schedule_run",
      assetId: "usd",
      amountMinor: 1n,
      holding: holding({ assetId: "usd", state: "locked" }),
    },
    code: "ASSET_RULE",
    params: { reason: "locked", unlockAt: null },
  },
  {
    name: "a split needs claimable profit",
    intent: { op: "split", assetId: "rial", amountMinor: 1n, holding: holding({ state: "free" }) },
    code: "ASSET_RULE",
    params: { reason: "not_claimable" },
  },
  {
    name: "a split of claimable profit is allowed and not limit-counted",
    ctx: { usedToday: { txMinor: 500_000_000n, withdrawMinor: 0n } },
    intent: {
      op: "split",
      assetId: "rial",
      amountMinor: 1n,
      holding: holding({ state: "claimable" }),
    },
  },
  {
    name: "a split is blocked while the account is read-only",
    ctx: { migrationStage: "moving" },
    intent: {
      op: "split",
      assetId: "rial",
      amountMinor: 1n,
      holding: holding({ state: "claimable" }),
    },
    code: "ACCOUNT_READ_ONLY",
    params: { stage: "moving" },
  },
  {
    name: "redeeming a gift needs the asset's KYC level",
    ctx: { kycLevel: 1 },
    intent: { op: "gift_redeem", assetId: "usd", amountMinor: 100n },
    code: "KYC_REQUIRED",
    params: { required: 2, current: 1 },
  },
  {
    name: "redeeming a gift counts against the daily limit",
    ctx: { usedToday: { txMinor: 499_999_999n, withdrawMinor: 0n } },
    intent: { op: "gift_redeem", assetId: "rial", amountMinor: 2n },
    code: "DAILY_LIMIT",
    params: { scope: "tx", left: "1", kyc: 2 },
  },
  {
    name: "redeeming a small gift is allowed",
    intent: { op: "gift_redeem", assetId: "rial", amountMinor: 1_000n },
  },
  {
    name: "a gift of a non-transferable asset is refused",
    intent: {
      op: "gift",
      assetId: "qtr-waqf",
      amountMinor: 1n,
      holding: holding({ assetId: "qtr-waqf" }),
    },
    code: "ASSET_RULE",
    params: { reason: "not_transferable", detail: "waqf cannot move" },
  },

  // ---- pocket actions ----------------------------------------------------------------------------
  {
    name: "a goal pocket can be locked",
    intent: { op: "lock_pocket", assetId: "rial", pocketId: "goal" },
  },
  {
    name: "the main pocket cannot be locked",
    intent: { op: "lock_pocket", assetId: "rial", pocketId: "main" },
    code: "ASSET_RULE",
    params: { reason: "pocket_kind", kind: "system" },
  },
  {
    name: "an unknown pocket is refused",
    intent: { op: "lock_pocket", assetId: "rial", pocketId: "not-mine" },
    code: "ASSET_RULE",
    params: { reason: "unknown_pocket" },
  },
  {
    name: "locking needs a verified identity",
    ctx: { kycLevel: 0 },
    intent: { op: "lock_pocket", assetId: "rial", pocketId: "goal" },
    code: "KYC_REQUIRED",
    params: { required: 1, current: 0 },
  },
  {
    name: "a locked goal can be edited and its lock extended",
    intent: { op: "edit_pocket", assetId: "rial", pocketId: "locked-goal" },
  },
  { name: "creating a pocket needs no pocket", intent: { op: "edit_pocket", assetId: "rial" } },
  {
    name: "the main pocket cannot be edited",
    intent: { op: "edit_pocket", assetId: "rial", pocketId: "main" },
    code: "ASSET_RULE",
    params: { reason: "pocket_kind", kind: "system" },
  },
  {
    name: "a pocket cannot be created while read-only",
    ctx: { migrationStage: "unmoved" },
    intent: { op: "edit_pocket", assetId: "rial" },
    code: "ACCOUNT_READ_ONLY",
    params: { stage: "unmoved" },
  },
];

describe("policy engine", () => {
  it.each(CASES)("$name", ({ ctx, intent, code, params }) => {
    const result = evaluate(ctxWith(ctx), intent);
    if (code === undefined) {
      expect(result).toEqual({ ok: true });
    } else {
      expect(result).toEqual({ ok: false, code, params: params ?? {} });
    }
  });

  it("answers every code the audit table lists", () => {
    const seen = new Set(CASES.flatMap((c) => (c.code ? [c.code] : [])));
    for (const code of [
      "ACCOUNT_READ_ONLY",
      "PRODUCT_UNAVAILABLE",
      "FUNDS_FROZEN",
      "POCKET_LOCKED",
      "KYC_REQUIRED",
      "BANK_UNVERIFIED",
      "DAILY_LIMIT",
      "ASSET_RULE",
      "INSUFFICIENT_FUNDS",
    ] as const) {
      expect(seen).toContain(code);
    }
  });

  it("never reads money as a number: params carry decimal strings", () => {
    const result = evaluate(ctxWith({ usedToday: { txMinor: 499_999_999n, withdrawMinor: 0n } }), {
      op: "topup",
      assetId: "rial",
      amountMinor: 5n,
    });
    expect(result).toMatchObject({ ok: false, params: { left: "1" } });
  });
});

describe("allowedActions", () => {
  const find = (list: ReturnType<typeof holdingActions>, action: string) =>
    list.find((a) => a.action === action);

  it("lists move, convert, withdraw and pay for a rial holding", () => {
    const actions = holdingActions(ctxWith(), holding());
    expect(actions.map((a) => a.action)).toEqual(["move", "convert", "withdraw", "pay"]);
    expect(actions.every((a) => a.allowed && a.reason === null)).toBe(true);
  });

  it("explains each refusal with a code and params", () => {
    const actions = holdingActions(
      ctxWith({ bankAccountIds: new Set() }),
      holding({ pocketId: "locked-goal" }),
    );
    expect(find(actions, "move")).toEqual({
      action: "move",
      allowed: false,
      reason: { code: "POCKET_LOCKED", params: { until: FUTURE.toISOString() } },
    });
    expect(find(actions, "withdraw")?.allowed).toBe(false);
  });

  it("refuses a frozen holding's every action", () => {
    const actions = holdingActions(ctxWith(), holding({ state: "blocked" }));
    expect(actions.every((a) => a.reason?.code === "FUNDS_FROZEN")).toBe(true);
  });

  it("offers move, lock and edit for a goal pocket and only move for the main pocket", () => {
    const goal = pocketActions(ctxWith(), "goal");
    expect(goal.map((a) => [a.action, a.allowed])).toEqual([
      ["move", true],
      ["lock", true],
      ["edit", true],
    ]);
    const main = pocketActions(ctxWith(), "main");
    expect(main.map((a) => [a.action, a.allowed])).toEqual([
      ["move", true],
      ["lock", false],
      ["edit", false],
    ]);
  });
});
