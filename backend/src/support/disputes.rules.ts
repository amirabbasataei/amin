/** The status workflow of a customer's case (DEVELOPMENT_PLAN.md Phase 13). */
export const DISPUTE_STATUSES = [
  "open",
  "in_progress",
  "waiting_customer",
  "resolved",
  "rejected",
] as const;
export type DisputeStatus = (typeof DISPUTE_STATUSES)[number];

export const DISPUTE_CATEGORIES = ["transaction", "account", "identity", "bank", "other"] as const;
export type DisputeCategory = (typeof DISPUTE_CATEGORIES)[number];

const NEXT: Record<DisputeStatus, readonly DisputeStatus[]> = {
  open: ["in_progress", "resolved", "rejected"],
  in_progress: ["waiting_customer", "resolved", "rejected"],
  waiting_customer: ["in_progress", "resolved", "rejected"],
  // A closed case can only be reopened.
  resolved: ["in_progress"],
  rejected: ["in_progress"],
};

export const isClosed = (status: DisputeStatus): boolean =>
  status === "resolved" || status === "rejected";

export interface Transition {
  to: DisputeStatus;
  /** Closing and reopening must say why. */
  noteRequired: boolean;
}

/** Where a case in `from` may go. The panel offers exactly these and never works them out itself. */
export function transitionsFrom(from: DisputeStatus): Transition[] {
  return NEXT[from].map((to) => ({ to, noteRequired: isClosed(to) || isClosed(from) }));
}

export function findTransition(from: DisputeStatus, to: DisputeStatus): Transition | undefined {
  return transitionsFrom(from).find((t) => t.to === to);
}
