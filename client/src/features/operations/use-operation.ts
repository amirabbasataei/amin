"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { newIdempotencyKey } from "@/lib/idempotency";
import type { Problem } from "@/lib/problem";
import type { Result } from "@/lib/store";
import type { Tx } from "@/lib/types";

export type OperationPhase = "form" | "review" | "done";

export type Submit = (key: string) => Result | Promise<Result>;

/**
 * State machine of one money operation: form -> review -> done.
 *
 * - **Idempotency key.** One `crypto.randomUUID()` per intent. It is stable while the same
 *   request may be retried (a refused or failed submit keeps it) and is replaced whenever the
 *   request changes or finishes: on `back`, `reset`, `refreshQuote` and after a successful
 *   submit. Pages never mint keys, so two operations can never share one.
 * - **Double submit.** `run` ignores calls while one is in flight.
 * - **Quote expiry.** With `quoteSeconds`, review starts a countdown and `quote.expired`
 *   turns true at zero. This counts down a fixed window on the browser clock because the
 *   temporary store has no quotes; once the API returns `expiresAt` (DEVELOPMENT_PLAN.md
 *   Phase 16) it counts down to that instead. It is display only: the server decides validity.
 * - **Failures.** A refused submit (`ok: false`) stays on the review step as `failure`; an
 *   unexpected throw is reported as `PRODUCT_UNAVAILABLE`, with the same key kept for a retry.
 */
export function useOperation({ quoteSeconds }: { quoteSeconds?: number } = {}) {
  const [phase, setPhase] = useState<OperationPhase>("form");
  const [key, setKey] = useState(newIdempotencyKey);
  const [tx, setTx] = useState<Tx | null>(null);
  const [failure, setFailure] = useState<Problem | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [deadline, setDeadline] = useState<number | null>(null);
  const [now, setNow] = useState(0);

  const startQuote = useCallback(() => {
    if (quoteSeconds === undefined) return;
    const t = Date.now();
    setNow(t);
    setDeadline(t + quoteSeconds * 1000);
  }, [quoteSeconds]);

  useEffect(() => {
    if (phase !== "review" || deadline === null) return;
    const id = setInterval(() => {
      const t = Date.now();
      setNow(t);
      if (t >= deadline) clearInterval(id);
    }, 1000);
    return () => clearInterval(id);
  }, [phase, deadline]);

  const toReview = useCallback(() => {
    setFailure(null);
    setPhase("review");
    startQuote();
  }, [startQuote]);

  const reset = useCallback(() => {
    setPhase("form");
    setTx(null);
    setFailure(null);
    setDeadline(null);
    setKey(newIdempotencyKey());
  }, []);

  /** Review -> form: the request is about to change, so it is a new intent. */
  const back = reset;

  const refreshQuote = useCallback(() => {
    setFailure(null);
    setKey(newIdempotencyKey());
    startQuote();
  }, [startQuote]);

  // A ref, not state: two clicks in the same tick must not both get through.
  const inFlight = useRef(false);
  const run = useCallback(
    async (submit: Submit) => {
      if (inFlight.current) return;
      inFlight.current = true;
      setSubmitting(true);
      setFailure(null);
      let result: Result;
      try {
        result = await submit(key);
      } catch {
        result = { ok: false, problem: { code: "PRODUCT_UNAVAILABLE" } };
      }
      inFlight.current = false;
      setSubmitting(false);
      if (result.ok) {
        setTx(result.tx);
        setPhase("done");
        setKey(newIdempotencyKey());
      } else {
        setFailure(result.problem);
      }
    },
    [key],
  );

  const secondsLeft =
    deadline === null ? undefined : Math.max(0, Math.ceil((deadline - now) / 1000));

  return {
    phase,
    key,
    tx,
    failure,
    submitting,
    toReview,
    back,
    reset,
    run,
    quote: {
      secondsLeft,
      expired: phase === "review" && secondsLeft === 0,
      refresh: refreshQuote,
    },
  };
}

export type Operation = ReturnType<typeof useOperation>;
