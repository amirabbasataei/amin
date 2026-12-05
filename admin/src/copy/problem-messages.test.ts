import { describe, expect, it } from "vitest";
import { ApiError, type ProblemCode } from "@/lib/api/problem";
import { COVERED_CODES, UNKNOWN_ERROR_MESSAGE, problemMessage } from "./problem-messages";

// The codes the screens can meet (sign-in, TOTP, enrolment, re-auth, staff, my account, users, cases).
const NEEDED: ProblemCode[] = [
  "INVALID_CREDENTIALS",
  "TOTP_INVALID",
  "TOTP_REQUIRED",
  "TOTP_ALREADY_ENROLLED",
  "STAFF_LOCKED",
  "RATE_LIMITED",
  "UNAUTHENTICATED",
  "PASSWORD_POLICY",
  "PASSWORD_CHANGE_REQUIRED",
  "REAUTH_REQUIRED",
  "FORBIDDEN",
  "IP_NOT_ALLOWED",
  "CSRF_INVALID",
  "CONFLICT",
  "NOT_FOUND",
  "VALIDATION",
  "IDEMPOTENCY_KEY_REQUIRED",
  "IDEMPOTENCY_KEY_REUSED",
  "IDEMPOTENCY_IN_PROGRESS",
  "INTERNAL",
  "DISPUTE_STATE",
  "DISPUTE_TRANSACTION_UNKNOWN",
  "DISPUTE_ASSIGNEE_INVALID",
];

describe("problemMessage", () => {
  it("has Persian copy for every code the admin screens can meet", () => {
    for (const code of NEEDED) {
      expect(COVERED_CODES, code).toContain(code);
      const text = problemMessage(new ApiError(400, code));
      expect(text, code).toMatch(/[؀-ۿ]/);
    }
    for (const code of ["NETWORK", "TIMEOUT"] as const) {
      expect(problemMessage(new ApiError(0, code))).toMatch(/[؀-ۿ]/);
    }
  });

  it("never shows English server text", () => {
    for (const code of COVERED_CODES) {
      expect(problemMessage(new ApiError(400, code, { title: "English" }))).not.toMatch(
        /[A-Za-z]{4}/,
      );
    }
  });

  it("explains each password-policy reason", () => {
    const reasons = [
      "too_short",
      "too_long",
      "breached",
      "too_simple",
      "contains_identity",
      "same_as_current",
    ];
    const texts = reasons.map((reason) =>
      problemMessage(new ApiError(400, "PASSWORD_POLICY", { reason })),
    );
    expect(new Set(texts).size).toBe(reasons.length);
    expect(texts[0]).toContain("۱۲");
  });

  it("falls back to a generic sentence for an unknown reason or code", () => {
    expect(problemMessage(new ApiError(400, "PASSWORD_POLICY", { reason: "new_reason" }))).toMatch(
      /رمز عبور/,
    );
    expect(problemMessage(new ApiError(418, "UNKNOWN"))).toBe(UNKNOWN_ERROR_MESSAGE);
    expect(problemMessage(new Error("boom"))).toBe(UNKNOWN_ERROR_MESSAGE);
    expect(problemMessage("text")).toBe(UNKNOWN_ERROR_MESSAGE);
  });

  it("says how long to wait when the server tells", () => {
    expect(problemMessage(new ApiError(429, "STAFF_LOCKED", { retryAfterSeconds: 600 }))).toContain(
      "۱۰ دقیقه",
    );
    expect(problemMessage(new ApiError(429, "RATE_LIMITED", {}))).toContain("اندکی بعد");
  });

  it("tells a super-admin-only refusal from a plain one", () => {
    const plain = problemMessage(new ApiError(403, "FORBIDDEN"));
    const special = problemMessage(new ApiError(403, "FORBIDDEN", { reason: "super_admin_only" }));
    expect(special).not.toBe(plain);
  });
});
