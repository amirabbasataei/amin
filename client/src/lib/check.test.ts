import { describe, expect, it } from "vitest";
import { ASSETS, LIMITS, seedState } from "./seed";
import { check } from "./store";
import type { Holding, WalletState } from "./types";

const base = (over: Partial<WalletState> = {}): WalletState => ({
  ...seedState(),
  migration: "done",
  kyc: 3,
  usedToday: { tx: 0, withdraw: 0 },
  ...over,
});

const rialHolding = (over: Partial<Holding> = {}): Holding => ({
  id: "h-test",
  pocketId: "main",
  assetId: "rial",
  state: "free",
  amount: 10_000_000,
  ...over,
});

/** `check` returns codes, never copy: the Persian text is in problem-messages.ts. */
describe("check() returns error codes", () => {
  it("passes a plain operation", () => {
    expect(check(base(), { op: "pay", amountRial: 1_000_000 })).toEqual({ ok: true });
  });

  it("ACCOUNT_READ_ONLY while the group is moving or not yet moved", () => {
    expect(check(base({ migration: "moving" }), { op: "withdraw" })).toEqual({
      ok: false,
      problem: { code: "ACCOUNT_READ_ONLY", params: { stage: "moving" } },
    });
    expect(check(base({ migration: "linked" }), { op: "withdraw" })).toEqual({
      ok: false,
      problem: { code: "ACCOUNT_READ_ONLY", params: { stage: "unmoved" } },
    });
  });

  it("FUNDS_FROZEN for a blocked holding", () => {
    const h = rialHolding({ state: "blocked" });
    expect(check(base(), { op: "move", holding: h })).toEqual({
      ok: false,
      problem: { code: "FUNDS_FROZEN" },
    });
  });

  it("POCKET_LOCKED for a holding in a pocket locked into the future", () => {
    const until = new Date(Date.now() + 864e5).toISOString();
    const s = base();
    s.pockets = s.pockets.map((p) => (p.id === "main" ? { ...p, lockedUntil: until } : p));
    expect(check(s, { op: "move", holding: rialHolding() })).toEqual({
      ok: false,
      problem: { code: "POCKET_LOCKED", params: { until } },
    });
  });

  it("KYC_REQUIRED when the level is below the asset's minimum", () => {
    const needsKyc = ASSETS.find((a) => a.rules.minKyc > 1);
    expect(needsKyc).toBeDefined();
    const res = check(base({ kyc: 1 }), { op: "convert", asset: needsKyc });
    expect(res).toEqual({
      ok: false,
      problem: {
        code: "KYC_REQUIRED",
        params: { required: needsKyc?.rules.minKyc, current: 1 },
      },
    });
  });

  it("BANK_UNVERIFIED for a withdrawal to an unverified account", () => {
    const s = base();
    s.banks = [{ id: "b1", bank: "ملی", iban: "IR0", owner: "x", verified: false }];
    expect(check(s, { op: "withdraw", bankId: "b1", amountRial: 1 })).toEqual({
      ok: false,
      problem: { code: "BANK_UNVERIFIED" },
    });
  });

  it("DAILY_LIMIT carries the scope and what is left", () => {
    const left = LIMITS[3].withdraw;
    expect(check(base(), { op: "withdraw", amountRial: left + 1 })).toEqual({
      ok: false,
      problem: { code: "DAILY_LIMIT", params: { scope: "withdraw", left, kyc: 3 } },
    });
    const txLeft = LIMITS[3].tx - 10;
    expect(
      check(base({ usedToday: { tx: 10, withdraw: 0 } }), { op: "pay", amountRial: txLeft + 1 }),
    ).toEqual({
      ok: false,
      problem: { code: "DAILY_LIMIT", params: { scope: "tx", left: txLeft, kyc: 3 } },
    });
  });

  it("ASSET_RULE for settling holdings and for assets that cannot be converted or are locked", () => {
    expect(check(base(), { op: "move", holding: rialHolding({ state: "pending" }) })).toEqual({
      ok: false,
      problem: { code: "ASSET_RULE", params: { reason: "settling" } },
    });

    const locked = rialHolding({ state: "locked", unlockAt: "2027-01-01T00:00:00.000Z" });
    const res = check(base(), { op: "convert", holding: locked });
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.problem.code).toBe("ASSET_RULE");

    const sealed = ASSETS.find((a) => a.rules.convertTo.length === 0);
    if (sealed) {
      const r = check(base(), {
        op: "convert",
        holding: rialHolding({ assetId: sealed.id }),
      });
      expect(r).toMatchObject({
        ok: false,
        problem: { code: "ASSET_RULE", params: { reason: "not_convertible" } },
      });
    }
  });

  it("INSUFFICIENT_FUNDS when the amount is above what is available", () => {
    expect(check(base(), { op: "pay", amountRial: 500, available: 100 })).toEqual({
      ok: false,
      problem: { code: "INSUFFICIENT_FUNDS", params: { available: 100 } },
    });
  });
});
