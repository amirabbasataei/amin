import { createHash } from "node:crypto";
import { DomainError } from "../platform/errors/domain-error";

export interface PostEntry {
  accountId: string;
  /** Signed minor units: positive credits the account, negative debits it. */
  amount: bigint;
}

export interface PostInput {
  idempotencyKey: string;
  type: string;
  entries: PostEntry[];
  meta?: Record<string, unknown>;
  /** Set by `reverse()` only: the transaction this one undoes. The database allows one reversal per transaction. */
  reversesId?: string;
}

// Domain errors: the exception filter maps them to problem+json through the platform catalog.
export class UnbalancedTransactionError extends DomainError {
  constructor(message?: string) {
    super("LEDGER_UNBALANCED", message);
  }
}
export class InsufficientFundsError extends DomainError {
  constructor(message?: string) {
    super("INSUFFICIENT_FUNDS", message);
  }
}
export class IdempotencyConflictError extends DomainError {
  constructor(message?: string) {
    super("IDEMPOTENCY_KEY_REUSED", message);
  }
}
export class UnknownAccountError extends DomainError {
  constructor(message?: string) {
    super("UNKNOWN_ACCOUNT", message);
  }
}

export class TransactionNotFoundError extends DomainError {
  constructor(message?: string) {
    super("LEDGER_TX_NOT_FOUND", message);
  }
}
export class AlreadyReversedError extends DomainError {
  constructor(message?: string) {
    super("LEDGER_ALREADY_REVERSED", message);
  }
}
export class NotReversibleError extends DomainError {
  constructor(message?: string) {
    super("LEDGER_NOT_REVERSIBLE", message);
  }
}

/**
 * Structural checks that need no database: at least two entries, no zero amounts,
 * no account twice. Throws UnbalancedTransactionError.
 */
export function assertWellFormed(entries: PostEntry[]): void {
  if (entries.length < 2)
    throw new UnbalancedTransactionError("A transaction needs at least two entries");
  const seen = new Set<string>();
  for (const e of entries) {
    if (e.amount === 0n)
      throw new UnbalancedTransactionError("Zero-amount entries are not allowed");
    if (seen.has(e.accountId))
      throw new UnbalancedTransactionError("An account may appear only once per transaction");
    seen.add(e.accountId);
  }
}

/** Entries must sum to zero within each asset. `assetOf` maps accountId to assetId. */
export function assertBalanced(entries: PostEntry[], assetOf: ReadonlyMap<string, string>): void {
  const sums = new Map<string, bigint>();
  for (const e of entries) {
    const asset = assetOf.get(e.accountId);
    if (asset === undefined)
      throw new UnbalancedTransactionError(`No asset for account ${e.accountId}`);
    sums.set(asset, (sums.get(asset) ?? 0n) + e.amount);
  }
  for (const [asset, sum] of sums) {
    if (sum !== 0n) throw new UnbalancedTransactionError(`Asset ${asset} is off by ${sum}`);
  }
}

/** Stable hash of what the caller asked for, used to detect an idempotency key reused with a different body. */
export function requestHash(input: PostInput): string {
  const entries = [...input.entries]
    .sort((a, b) => (a.accountId < b.accountId ? -1 : a.accountId > b.accountId ? 1 : 0))
    .map((e) => [e.accountId, e.amount.toString(10)]);
  return createHash("sha256")
    .update(
      JSON.stringify({
        type: input.type,
        entries,
        meta: input.meta ?? {},
        reversesId: input.reversesId, // omitted from the JSON when undefined, so older hashes still match
      }),
    )
    .digest("hex");
}
