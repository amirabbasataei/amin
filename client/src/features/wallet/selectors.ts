"use client";
import { useDemoStore } from "@/lib/store";

export { STATE_LABEL } from "./state-label";

/** Pocket display name by id ("" when unknown) on the temporary store. @deprecated temp */
export function usePocketName() {
  const { state } = useDemoStore();
  return (id: string) => state.pockets.find((p) => p.id === id)?.name ?? "";
}
