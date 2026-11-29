/**
 * A fresh idempotency key (UUID v4). Create one per user intent: the same key may be re-sent to
 * retry the same request, but any change to the request needs a new key (the backend answers
 * `IDEMPOTENCY_KEY_REUSED` for the same key with a different body). Never share a key between
 * two operations; use `useOperation` (features/operations) rather than minting keys in pages.
 */
export const newIdempotencyKey = (): string => crypto.randomUUID();
