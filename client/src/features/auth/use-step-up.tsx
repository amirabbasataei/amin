"use client";
import { useCallback, useState, type ReactNode } from "react";
import { isApiError } from "@/lib/api/problem";
import { stepUpApi } from "./api";
import type { StepUpPurpose } from "./passkey";
import { StepUpDialog, type StepUpApi, type StepUpMethod } from "./StepUpDialog";

/** The customer closed the step-up dialog: nothing happened and nothing needs explaining. */
export class StepUpCancelled extends Error {
  constructor() {
    super("step-up cancelled");
    this.name = "StepUpCancelled";
  }
}

interface Ask {
  purpose: StepUpPurpose;
  methods: StepUpMethod[];
}

function stepUpAsked(error: unknown): Ask | null {
  if (!isApiError(error) || error.code !== "STEP_UP_REQUIRED") return null;
  const { purpose, methods } = error.params;
  if (typeof purpose !== "string" || !Array.isArray(methods)) return null;
  return { purpose: purpose as StepUpPurpose, methods: methods as StepUpMethod[] };
}

/**
 * Wraps a sensitive call. When the API answers `401 STEP_UP_REQUIRED`, the dialog asks for a fresh proof of
 * identity and the same call is made once more. `action` must send the same body with the same idempotency
 * key both times (nothing happened the first time). Render `dialog` somewhere in the screen.
 */
export function useStepUp(api: StepUpApi = stepUpApi) {
  const [pending, setPending] = useState<
    (Ask & { resolve: () => void; reject: (e: Error) => void }) | null
  >(null);

  const run = useCallback(async <T,>(action: () => Promise<T>): Promise<T> => {
    try {
      return await action();
    } catch (error) {
      const ask = stepUpAsked(error);
      if (!ask) throw error;
      await new Promise<void>((resolve, reject) => setPending({ ...ask, resolve, reject }));
      return action(); // a second refusal is an error like any other
    }
  }, []);

  const dialog: ReactNode = pending ? (
    <StepUpDialog
      open
      purpose={pending.purpose}
      methods={pending.methods}
      api={api}
      onDone={() => {
        setPending(null);
        pending.resolve();
      }}
      onClose={() => {
        setPending(null);
        pending.reject(new StepUpCancelled());
      }}
    />
  ) : null;

  return { run, dialog };
}
