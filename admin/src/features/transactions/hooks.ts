"use client";
import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api/client";

export function useTransaction(ref: string, enabled: boolean) {
  return useQuery({
    queryKey: ["admin", "transactions", ref],
    queryFn: () =>
      api.call(api.client.GET("/admin/transactions/{ref}", { params: { path: { ref } } })),
    enabled,
    retry: false,
  });
}

/** Where a typed reference leads. The server normalises it (case, dash, lookalike letters). */
export const transactionPath = (typed: string) =>
  `/transactions/${encodeURIComponent(typed.replace(/\s/g, ""))}`;
