import {
  LIMIT_EXEMPT_OPS,
  type AssetPolicy,
  type HoldingRef,
  type PolicyCode,
  type PolicyContext,
  type PolicyIntent,
  type PolicyOp,
  type PolicyResult,
} from "./policy.types";

const OK: PolicyResult = { ok: true };

function deny(code: PolicyCode, params: Record<string, unknown> = {}): PolicyResult {
  return { ok: false, code, params };
}

const iso = (d: Date | null | undefined) => (d ? d.toISOString() : null);
const nonNegative = (n: bigint) => (n < 0n ? 0n : n);

/** Operations that spend, convert or send a holding (everything except moves and splits between own pockets). */
const BLOCKED_WHEN_LOCKED: readonly PolicyOp[] = [
  "convert",
  "withdraw",
  "trade",
  "gold",
  "give",
  "pay",
  "gift",
  "schedule_run",
];
const NEEDS_TRANSFERABLE: readonly PolicyOp[] = ["move", "gift"];

/**
 * The rules engine: one pure function, the server-side port of the client's `check()` plus the branches the
 * demo never evaluated (conversion limits, schedules, splits, gift redemption). It reads only the context the
 * server loaded and the intent, never a clock or the database, so every branch is a table-driven unit test.
 *
 * It answers the first rule that fails, in a fixed order so the customer sees the most fundamental reason:
 * migration, suspension, product outage, frozen funds, pocket lock, KYC, limits, asset rules, funds.
 * Amounts the caller leaves out are probed with one minor unit ("may I do this at all?"), which is how
 * `allowedActions` asks.
 */
export function evaluate(ctx: PolicyContext, intent: PolicyIntent): PolicyResult {
  if (ctx.migrationStage !== "done")
    return deny("ACCOUNT_READ_ONLY", { stage: ctx.migrationStage });
  if (ctx.accountStatus !== "active") return deny("ACCOUNT_SUSPENDED");

  if (intent.op === "lock_pocket" || intent.op === "edit_pocket")
    return evaluatePocketOp(ctx, intent);

  const asset = ctx.assets.get(intent.assetId);
  // The demo's asset() fell back to rial for an unknown id; an unknown asset is a refusal here.
  if (!asset) return deny("ASSET_RULE", { reason: "unknown_asset" });

  if (ctx.productOutages.has(asset.product)) {
    return deny("PRODUCT_UNAVAILABLE", { product: asset.product });
  }

  const holding = intent.holding;
  if (holding?.state === "blocked") return deny("FUNDS_FROZEN");

  const pocketId = holding?.pocketId ?? intent.pocketId;
  if (pocketId !== undefined) {
    const until = ctx.pockets.get(pocketId)?.lockedUntil;
    if (until && until.getTime() > ctx.now.getTime()) {
      return deny("POCKET_LOCKED", { until: until.toISOString() });
    }
  }

  if (ctx.kycLevel < asset.rules.minKyc) {
    return deny("KYC_REQUIRED", { required: asset.rules.minKyc, current: ctx.kycLevel });
  }

  const limit = checkLimits(ctx, intent, asset);
  if (limit) return limit;

  if (intent.op === "withdraw") {
    if (!asset.rules.withdrawable) {
      return deny("ASSET_RULE", {
        reason: "not_withdrawable",
        detail: asset.rules.noWithdrawReason,
      });
    }
  }

  if (holding) {
    const rule = checkHoldingRules(intent, asset, holding);
    if (rule) return rule;
    const need = intent.amountMinor ?? 1n;
    if (need > holding.availableMinor) {
      return deny("INSUFFICIENT_FUNDS", { available: holding.availableMinor.toString(10) });
    }
  }
  return OK;
}

function checkLimits(
  ctx: PolicyContext,
  intent: PolicyIntent,
  asset: AssetPolicy,
): PolicyResult | null {
  const isWithdraw = intent.op === "withdraw";

  if (isWithdraw) {
    // Only a bank account that matched the customer's verified name is ever stored, so "in the list" is
    // "verified". A missing or someone else's id answers the same way, so ids cannot be probed.
    if (intent.bankAccountId !== undefined) {
      if (!ctx.bankAccountIds.has(intent.bankAccountId)) return deny("BANK_UNVERIFIED");
    } else if (ctx.bankAccountIds.size === 0) {
      return deny("BANK_UNVERIFIED");
    }
  } else if (LIMIT_EXEMPT_OPS.includes(intent.op)) {
    return null;
  }

  const amount =
    intent.amountRialMinor ?? (asset.kind === "rial" ? intent.amountMinor : undefined) ?? 1n;
  const kyc = ctx.kycLevel;

  const perTx = ctx.limits.perTxMinor;
  if (perTx !== null && amount > perTx) {
    return deny("DAILY_LIMIT", { scope: "per_tx", left: perTx.toString(10), kyc });
  }
  const left = nonNegative(
    isWithdraw
      ? ctx.limits.dailyWithdrawMinor - ctx.usedToday.withdrawMinor
      : ctx.limits.dailyTxMinor - ctx.usedToday.txMinor,
  );
  if (amount > left) {
    return deny("DAILY_LIMIT", {
      scope: isWithdraw ? "withdraw" : "tx",
      left: left.toString(10),
      kyc,
    });
  }
  return null;
}

function checkHoldingRules(
  intent: PolicyIntent,
  asset: AssetPolicy,
  holding: HoldingRef,
): PolicyResult | null {
  const { op } = intent;

  if (NEEDS_TRANSFERABLE.includes(op) && !asset.rules.transferable) {
    return deny("ASSET_RULE", { reason: "not_transferable", detail: asset.rules.noWithdrawReason });
  }
  // Money that has not arrived (pending) or is held as collateral (pledged) cannot be used for anything.
  if (holding.state === "pending" || holding.state === "pledged") {
    return deny("ASSET_RULE", { reason: "settling" });
  }
  if (op === "split" && holding.state !== "claimable") {
    return deny("ASSET_RULE", { reason: "not_claimable" });
  }
  if (holding.state === "locked" && BLOCKED_WHEN_LOCKED.includes(op)) {
    return deny("ASSET_RULE", { reason: "locked", unlockAt: iso(holding.unlockAt) });
  }
  if (op === "convert") {
    if (asset.rules.convertTo.length === 0) {
      return deny("ASSET_RULE", {
        reason: "not_convertible",
        detail: asset.rules.noWithdrawReason,
        unlockAt: iso(holding.unlockAt),
      });
    }
    if (
      intent.targetAssetId !== undefined &&
      !asset.rules.convertTo.includes(intent.targetAssetId)
    ) {
      return deny("ASSET_RULE", { reason: "convert_target", target: intent.targetAssetId });
    }
  }
  return null;
}

/** Locking and editing a pocket: only the customer's own goal pockets, and a lock also needs a verified identity. */
function evaluatePocketOp(ctx: PolicyContext, intent: PolicyIntent): PolicyResult {
  // `edit_pocket` without a pocket is "make a new one": only the migration and suspension rules apply.
  if (intent.op === "edit_pocket" && intent.pocketId === undefined) return OK;
  const pocket = intent.pocketId === undefined ? undefined : ctx.pockets.get(intent.pocketId);
  if (!pocket) return deny("ASSET_RULE", { reason: "unknown_pocket" });
  if (pocket.kind !== "goal")
    return deny("ASSET_RULE", { reason: "pocket_kind", kind: pocket.kind });
  if (intent.op === "lock_pocket") {
    const required = ctx.assets.get("rial")?.rules.minKyc ?? 1;
    if (ctx.kycLevel < required) return deny("KYC_REQUIRED", { required, current: ctx.kycLevel });
  }
  return OK;
}
