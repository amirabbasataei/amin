"use client";
import { useQueryClient } from "@tanstack/react-query";
import { useCallback } from "react";
import { walletKeys } from "@/features/wallet/hooks";
import { api, intentHeaders } from "@/lib/api/client";

export interface NewPocket {
  name: string;
  color: string;
  icon: string;
  goalMinor?: string;
}

export const createPocket = (body: NewPocket, key: string) =>
  api.call(api.client.POST("/pockets", { params: { header: intentHeaders(key) }, body }));

/** Irreversible, and the server asks for a step-up first. */
export const lockPocket = (id: string, until: string, key: string) =>
  api.call(
    api.client.POST("/pockets/{id}/lock", {
      params: { header: intentHeaders(key), path: { id } },
      body: { until },
    }),
  );

/** What a change to pockets makes stale. */
export function useRefreshPockets() {
  const qc = useQueryClient();
  return useCallback(
    () =>
      Promise.all([
        qc.invalidateQueries({ queryKey: walletKeys.pockets }),
        qc.invalidateQueries({ queryKey: walletKeys.wallet }),
      ]),
    [qc],
  );
}
