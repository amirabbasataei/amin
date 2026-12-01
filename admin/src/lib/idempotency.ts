/**
 * One idempotency key per user intent (DEVELOPMENT_PLAN.md section 5): a UUID v4, created when the person
 * starts the action and kept while the same request is retried, replaced once it succeeded. Never derive it
 * from the request body and never share one between two actions.
 */
export function newIdempotencyKey(): string {
  return crypto.randomUUID();
}
