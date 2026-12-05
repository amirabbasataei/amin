import { describe, expect, it } from "vitest";
import type { Problem, ProblemCode } from "@/lib/problem";
import { problemMessage } from "./problem-messages";

// One sample per code (and per variant). The `satisfies` keeps this list in step with the type:
// adding a code to `Problem` without a sample here fails typecheck.
const SAMPLES = {
  ACCOUNT_READ_ONLY: [
    { code: "ACCOUNT_READ_ONLY", params: { stage: "moving" } },
    { code: "ACCOUNT_READ_ONLY", params: { stage: "unmoved" } },
  ],
  PRODUCT_UNAVAILABLE: [{ code: "PRODUCT_UNAVAILABLE" }],
  FUNDS_FROZEN: [{ code: "FUNDS_FROZEN" }],
  POCKET_LOCKED: [{ code: "POCKET_LOCKED", params: { until: "2027-01-01T00:00:00.000Z" } }],
  KYC_REQUIRED: [{ code: "KYC_REQUIRED", params: { required: 3, current: 1 } }],
  BANK_UNVERIFIED: [{ code: "BANK_UNVERIFIED" }],
  DAILY_LIMIT: [
    { code: "DAILY_LIMIT", params: { scope: "withdraw", left: 5_000_000, kyc: 1 } },
    { code: "DAILY_LIMIT", params: { scope: "tx", left: 0, kyc: 3 } },
  ],
  ASSET_RULE: [
    { code: "ASSET_RULE", params: { reason: "not_transferable" } },
    { code: "ASSET_RULE", params: { reason: "settling" } },
    { code: "ASSET_RULE", params: { reason: "not_convertible", detail: "فقط سود برداشت می‌شود" } },
    { code: "ASSET_RULE", params: { reason: "locked", unlockAt: "2027-01-01T00:00:00.000Z" } },
  ],
  INSUFFICIENT_FUNDS: [{ code: "INSUFFICIENT_FUNDS", params: { available: 1_000 } }],
  QUOTE_EXPIRED: [{ code: "QUOTE_EXPIRED" }],
  PAYMENT_FAILED: [{ code: "PAYMENT_FAILED" }],
  PAYMENT_CANCELLED: [{ code: "PAYMENT_CANCELLED" }],
  PAYMENT_EXPIRED: [{ code: "PAYMENT_EXPIRED" }],
  PAYMENT_REVIEW: [{ code: "PAYMENT_REVIEW" }],
  PSP_UNAVAILABLE: [{ code: "PSP_UNAVAILABLE" }],
  AMOUNT_OUT_OF_RANGE: [
    { code: "AMOUNT_OUT_OF_RANGE", params: { minMinor: "10000", maxMinor: "1000000000" } },
  ],
  ACCOUNT_SUSPENDED: [{ code: "ACCOUNT_SUSPENDED" }],
  NOT_SENT: [{ code: "NOT_SENT", params: { reason: "پاسخی نرسید." } }],
  PAYOUT_RETURNED: [{ code: "PAYOUT_RETURNED", params: { amount: 2_000_000, pocket: "کیف اصلی" } }],
  GIFT_CODE_INVALID: [{ code: "GIFT_CODE_INVALID" }],
  GIFT_CODE_USED: [{ code: "GIFT_CODE_USED" }],
} satisfies Record<ProblemCode, Problem[]>;

describe("problemMessage", () => {
  const all = Object.values(SAMPLES).flat() as Problem[];

  it.each(all.map((p) => [JSON.stringify(p), p] as const))(
    "%s has the full three-part message",
    (_name, p) => {
      const m = problemMessage(p);
      for (const part of [m.title, m.where, m.what, m.next]) {
        expect(part.trim().length).toBeGreaterThan(0);
        expect(part).not.toMatch(/undefined|NaN|\[object/);
      }
      if (m.action) expect(m.action.href.startsWith("/")).toBe(true);
    },
  );

  it("explains the daily limit with the amount left and offers a higher limit below level 3", () => {
    const m = problemMessage({
      code: "DAILY_LIMIT",
      params: { scope: "withdraw", left: 5_000_000, kyc: 1 },
    });
    expect(m.title).toBe("سقف برداشت امروز پر می‌شود");
    expect(m.what).toContain("۵٬۰۰۰٬۰۰۰");
    expect(m.action?.href).toBe("/verify");
    const top = problemMessage({
      code: "DAILY_LIMIT",
      params: { scope: "tx", left: 0, kyc: 3 },
    });
    expect(top.title).toBe("سقف تراکنش امروز پر می‌شود");
    expect(top.action).toBeUndefined();
  });

  it("tells a returned payout where the money is", () => {
    const m = problemMessage({
      code: "PAYOUT_RETURNED",
      params: { amount: 2_000_000, pocket: "کیف اصلی" },
    });
    expect(m.where).toContain("کیف اصلی");
    expect(m.action?.href).toBe("/settings");
  });
});
