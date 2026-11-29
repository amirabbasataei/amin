import type { KycLevel } from "./types";

/**
 * A refused operation, as an error code plus parameters. This is the shape of the backend's
 * RFC 9457 problem+json body (`code`, `params`; DEVELOPMENT_PLAN.md §5), so swapping the temporary
 * store for the API changes where problems come from, not how they are shown. The Persian copy
 * lives in one place: `features/operations/problem-messages.ts`.
 *
 * Money in `params` is still a number here because the temporary store works in numbers; the
 * API will send decimal strings.
 */
export type Problem =
  | { code: "ACCOUNT_READ_ONLY"; params: { stage: "moving" | "unmoved" } }
  | { code: "PRODUCT_UNAVAILABLE" }
  | { code: "FUNDS_FROZEN" }
  | { code: "POCKET_LOCKED"; params: { until: string } }
  | { code: "KYC_REQUIRED"; params: { required: KycLevel; current: KycLevel } }
  | { code: "BANK_UNVERIFIED" }
  | { code: "DAILY_LIMIT"; params: { scope: "withdraw" | "tx"; left: number; kyc: KycLevel } }
  | {
      code: "ASSET_RULE";
      params: {
        reason: "not_transferable" | "settling" | "not_convertible" | "locked";
        detail?: string;
        unlockAt?: string;
      };
    }
  | { code: "INSUFFICIENT_FUNDS"; params: { available: number } }
  | { code: "QUOTE_EXPIRED" }
  | { code: "PAYMENT_FAILED" }
  | { code: "PAYOUT_RETURNED"; params: { amount: number; pocket: string } }
  | { code: "GIFT_CODE_INVALID" }
  | { code: "GIFT_CODE_USED" };

export type ProblemCode = Problem["code"];
