import { evaluate } from "./policy.engine";
import type { HoldingRef, PolicyContext, PolicyResult } from "./policy.types";

export interface ActionView {
  action: string;
  allowed: boolean;
  /** Why not: the problem code and params the front-end already knows how to explain. Null when allowed. */
  reason: { code: string; params: Record<string, unknown> } | null;
}

const view = (action: string, result: PolicyResult): ActionView => ({
  action,
  allowed: result.ok,
  reason: result.ok ? null : { code: result.code, params: result.params },
});

/** The things a customer can try on a holding. The UI shows or disables a button from this list, never from its own rules. */
export const HOLDING_ACTIONS = ["move", "convert", "withdraw", "pay"] as const;
/** Pocket-level questions. */
export const POCKET_ACTIONS = ["move", "lock", "edit"] as const;

/**
 * `allowedActions` for one holding: the policy engine asked "may this customer do X with this?" without an
 * amount. Amount-dependent refusals (a limit smaller than the amount, funds) are decided again, with the real
 * amount, when the operation is submitted.
 */
export function holdingActions(ctx: PolicyContext, holding: HoldingRef): ActionView[] {
  return HOLDING_ACTIONS.map((action) =>
    view(action, evaluate(ctx, { op: action, assetId: holding.assetId, holding })),
  );
}

export function pocketActions(ctx: PolicyContext, pocketId: string): ActionView[] {
  return [
    view("move", evaluate(ctx, { op: "move", assetId: "rial", pocketId })),
    view("lock", evaluate(ctx, { op: "lock_pocket", assetId: "rial", pocketId })),
    view("edit", evaluate(ctx, { op: "edit_pocket", assetId: "rial", pocketId })),
  ];
}
