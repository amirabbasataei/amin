"use client";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback } from "react";
import { walletKeys } from "@/features/wallet/hooks";
import { api, intentHeaders } from "@/lib/api/client";

export interface NewTopup {
  pocketId: string;
  /** Rial minor units. */
  amountMinor: string;
}

/** Asks the server to start a payment; the answer names the gateway page to go to. */
export const createTopup = (body: NewTopup, key: string) =>
  api.call(api.client.POST("/topups", { params: { header: intentHeaders(key) }, body }));

const POLL_MS = 4_000;

/**
 * One top-up as the server has it. While it waits for the bank the page asks again every few seconds; only
 * the server ever says it succeeded.
 */
export const useTopup = (id: string) =>
  useQuery({
    queryKey: ["topup", id] as const,
    queryFn: () => api.call(api.client.GET("/topups/{id}", { params: { path: { id } } })),
    refetchInterval: (query) => {
      const status = query.state.data?.status;
      return status === "pending" || status === "created" ? POLL_MS : false;
    },
  });

/** What money arriving makes stale. */
export function useRefreshMoney() {
  const qc = useQueryClient();
  return useCallback(
    () =>
      Promise.all(
        [walletKeys.wallet, walletKeys.pockets, walletKeys.transactions].map((queryKey) =>
          qc.invalidateQueries({ queryKey }),
        ),
      ),
    [qc],
  );
}
