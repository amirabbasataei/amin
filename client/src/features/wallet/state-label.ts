import type { BalanceState } from "@/lib/types";

/** How each balance state reads. */
export const STATE_LABEL: Record<BalanceState, string> = {
  free: "آزاد",
  blocked: "مسدود",
  locked: "قفل‌شده",
  pending: "در انتظار تسویه",
  pledged: "وثیقه‌شده",
  claimable: "قابل‌برداشت",
};
