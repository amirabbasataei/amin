"use client";
import { useState } from "react";
import { newIdempotencyKey } from "./idempotency";

/**
 * The idempotency key of a one-off action outside `OperationFlow` (create a pocket, add a bank account). The
 * same request keeps its key while it is retried (also across a step-up), so a retry after a lost answer
 * replays instead of doing it twice; a changed request, or the next one after a success, gets a new key.
 *
 * `keyFor(request)` returns the key for that request body; call `done()` once it has succeeded.
 */
export function createIntentKey(make: () => string = newIdempotencyKey) {
  let held: { fingerprint: string; key: string } | null = null;
  return {
    keyFor(request: unknown): string {
      const fingerprint = JSON.stringify(request) ?? "";
      if (held?.fingerprint !== fingerprint) held = { fingerprint, key: make() };
      return held.key;
    },
    done(): void {
      held = null;
    },
  };
}

export function useIntentKey() {
  const [intent] = useState(() => createIntentKey());
  return intent;
}
