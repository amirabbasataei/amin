import { problemText } from "@/features/errors/problem-text";
import { isApiError } from "@/lib/api/problem";
import type { Problem } from "@/lib/problem";

const text = (v: unknown) => (typeof v === "string" ? v : "0");
const level = (v: unknown) => (typeof v === "number" ? v : 0);

/**
 * A refusal from the API as the `Problem` a money flow shows. Codes with their own three-part message keep
 * their params; anything else (including no answer at all) becomes `NOT_SENT` with the one-sentence reason.
 */
export function apiProblem(error: unknown): Problem {
  if (isApiError(error)) {
    const p = error.params;
    switch (error.code) {
      case "DAILY_LIMIT": {
        const scope = p.scope === "per_tx" || p.scope === "withdraw" ? p.scope : "tx";
        return { code: "DAILY_LIMIT", params: { scope, left: text(p.left), kyc: level(p.kyc) } };
      }
      case "KYC_REQUIRED":
        return {
          code: "KYC_REQUIRED",
          params: { required: level(p.required), current: level(p.current) },
        };
      case "AMOUNT_OUT_OF_RANGE":
        return {
          code: "AMOUNT_OUT_OF_RANGE",
          params: { minMinor: text(p.minMinor), maxMinor: text(p.maxMinor) },
        };
      case "PSP_UNAVAILABLE":
      case "PRODUCT_UNAVAILABLE":
      case "ACCOUNT_SUSPENDED":
        return { code: error.code };
    }
  }
  return { code: "NOT_SENT", params: { reason: problemText(error) } };
}
