/**
 * The one catalog of API error codes (DEVELOPMENT_PLAN.md section 5). Each front-end maps a code to
 * Persian copy in its own `problem-messages.ts`; the server only sends the code and its params.
 * Add a code here before throwing it anywhere.
 */
export const PROBLEM_CODES = {
  // Authorization decisions ported from the client's check() (FRONTEND_AUDIT_PLAN.md section 1b)
  ACCOUNT_READ_ONLY: { status: 403, title: "Account is read-only" },
  PRODUCT_UNAVAILABLE: { status: 503, title: "Product is unavailable" },
  FUNDS_FROZEN: { status: 403, title: "Funds are frozen" },
  POCKET_LOCKED: { status: 403, title: "Pocket is locked" },
  KYC_REQUIRED: { status: 403, title: "A higher KYC level is required" },
  BANK_UNVERIFIED: { status: 403, title: "Bank account is not verified" },
  DAILY_LIMIT: { status: 403, title: "Daily limit exceeded" },
  ASSET_RULE: { status: 403, title: "Not allowed for this asset" },
  INSUFFICIENT_FUNDS: { status: 409, title: "Insufficient funds" },
  POCKET_LIMIT: { status: 409, title: "The maximum number of pockets is reached" },
  // Quotes, auth, approvals
  QUOTE_EXPIRED: { status: 409, title: "Quote expired" },
  QUOTE_MISMATCH: { status: 409, title: "Quote does not match the request" },
  STEP_UP_REQUIRED: { status: 401, title: "Step-up verification required" },
  OTP_INVALID: { status: 400, title: "Invalid one-time code" },
  OTP_LOCKED: { status: 429, title: "Too many attempts; try later" },
  ACCOUNT_SUSPENDED: { status: 403, title: "Account is suspended or closed" },
  SMS_UNAVAILABLE: { status: 503, title: "The one-time code could not be sent" },
  PASSKEY_INVALID: { status: 400, title: "The passkey could not be verified" },
  PASSKEY_LIMIT: { status: 409, title: "The maximum number of passkeys is registered" },
  // KYC and bank accounts (Phase 10)
  NATIONAL_ID_INVALID: { status: 400, title: "The national ID is not valid" },
  KYC_IDENTITY_MISMATCH: {
    status: 422,
    title: "The national ID does not belong to this mobile number",
  },
  KYC_IDENTITY_IN_USE: {
    status: 409,
    title: "This national ID is already used by another account",
  },
  KYC_ALREADY_VERIFIED: { status: 409, title: "The identity is already verified" },
  KYC_PREREQUISITE: { status: 409, title: "A lower KYC level must be completed first" },
  KYC_CASE_OPEN: { status: 409, title: "A verification for this level is already in progress" },
  KYC_PROVIDER_UNAVAILABLE: { status: 503, title: "The verification service is unavailable" },
  IBAN_INVALID: { status: 400, title: "The IBAN is not valid" },
  IBAN_NOT_FOUND: { status: 422, title: "No active account was found for this IBAN" },
  BANK_OWNER_MISMATCH: { status: 422, title: "The account owner does not match the verified name" },
  BANK_ACCOUNT_EXISTS: { status: 409, title: "This bank account is already added" },
  BANK_ACCOUNT_LIMIT: { status: 409, title: "The maximum number of bank accounts is added" },
  APPROVAL_SELF_FORBIDDEN: { status: 403, title: "A request cannot be approved by its maker" },
  // Top-up (Phase 15)
  AMOUNT_OUT_OF_RANGE: { status: 422, title: "The amount is outside the allowed range" },
  PSP_UNAVAILABLE: { status: 503, title: "The payment gateway is unavailable" },
  // Disputes (Phase 13)
  DISPUTE_STATE: { status: 409, title: "The case is not in a state that allows this" },
  DISPUTE_TRANSACTION_UNKNOWN: {
    status: 422,
    title: "The transaction does not belong to this customer",
  },
  DISPUTE_ASSIGNEE_INVALID: { status: 422, title: "This staff member cannot be assigned cases" },
  // Staff (admin listener)
  INVALID_CREDENTIALS: { status: 401, title: "Wrong login or password" },
  TOTP_REQUIRED: { status: 401, title: "Second factor required" },
  TOTP_INVALID: { status: 401, title: "Invalid authenticator or recovery code" },
  TOTP_ALREADY_ENROLLED: { status: 409, title: "Authenticator is already set up" },
  STAFF_LOCKED: { status: 429, title: "Too many attempts; try later" },
  PASSWORD_POLICY: { status: 400, title: "Password does not meet the policy" },
  PASSWORD_CHANGE_REQUIRED: { status: 403, title: "The password must be changed first" },
  REAUTH_REQUIRED: { status: 403, title: "Confirm with your authenticator code first" },
  IP_NOT_ALLOWED: { status: 403, title: "This address may not use the admin API" },
  // Platform
  VALIDATION: { status: 400, title: "Request validation failed" },
  BAD_REQUEST: { status: 400, title: "Malformed request" },
  UNAUTHENTICATED: { status: 401, title: "Authentication required" },
  FORBIDDEN: { status: 403, title: "Forbidden" },
  NOT_FOUND: { status: 404, title: "Not found" },
  CONFLICT: { status: 409, title: "Conflicts with existing data" },
  CSRF_INVALID: { status: 403, title: "CSRF check failed" },
  RATE_LIMITED: { status: 429, title: "Too many requests" },
  IDEMPOTENCY_KEY_REQUIRED: { status: 400, title: "Idempotency-Key header is required" },
  IDEMPOTENCY_KEY_REUSED: {
    status: 409,
    title: "Idempotency key was already used with a different request",
  },
  IDEMPOTENCY_IN_PROGRESS: {
    status: 409,
    title: "A request with this idempotency key is still in progress",
  },
  NOT_IMPLEMENTED: { status: 501, title: "Not implemented" },
  // Ledger invariants (these indicate a bug in the caller, not a user mistake)
  LEDGER_UNBALANCED: { status: 500, title: "Ledger transaction is unbalanced" },
  UNKNOWN_ACCOUNT: { status: 500, title: "Unknown ledger account" },
  LEDGER_TX_NOT_FOUND: { status: 404, title: "Ledger transaction not found" },
  LEDGER_ALREADY_REVERSED: { status: 409, title: "Ledger transaction was already reversed" },
  LEDGER_NOT_REVERSIBLE: { status: 409, title: "A reversal cannot itself be reversed" },
  INTERNAL: { status: 500, title: "Internal error" },
} as const;

export type ProblemCode = keyof typeof PROBLEM_CODES;

export function isProblemCode(value: unknown): value is ProblemCode {
  return typeof value === "string" && Object.hasOwn(PROBLEM_CODES, value);
}
