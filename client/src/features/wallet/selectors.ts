"use client";
import { useWallet } from "@/lib/store";
import type { BalanceState } from "@/lib/types";

export const STATE_LABEL: Record<BalanceState, string> = {
  free: "آزاد",
  blocked: "مسدود",
  locked: "قفل‌شده",
  pending: "در انتظار تسویه",
  pledged: "وثیقه‌شده",
  claimable: "قابل‌برداشت",
};

/** Pocket display name by id ("" when unknown). */
export function usePocketName() {
  const { state } = useWallet();
  return (id: string) => state.pockets.find((p) => p.id === id)?.name ?? "";
}
