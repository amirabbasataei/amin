"use client";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback } from "react";
import { meKey } from "@/features/auth/hooks";
import { walletKeys } from "@/features/wallet/hooks";
import { api, intentHeaders } from "@/lib/api/client";

export const kycKeys = { status: ["kyc"] as const, limits: ["limits"] as const };

/**
 * Identity state and cases. While a case waits for the provider the page asks again every few seconds;
 * only the server can raise a level.
 */
export const useKyc = () =>
  useQuery({
    queryKey: kycKeys.status,
    queryFn: () => api.call(api.client.GET("/kyc")),
    refetchInterval: (query) =>
      query.state.data?.cases.some((c) => c.status === "pending") ? 5_000 : false,
  });

/** The limits in force for the level the customer has (`level` keys the cache so a new level refetches). */
export const useLimits = (level: number | undefined) =>
  useQuery({
    queryKey: [...kycKeys.limits, level],
    queryFn: () => api.call(api.client.GET("/me/limits")),
    enabled: level !== undefined,
  });

export interface IdentityInput {
  nationalId: string;
  birthDate: { year: number; month: number; day: number };
}

export const verifyIdentity = (body: IdentityInput, key: string) =>
  api.call(api.client.POST("/kyc/identity", { params: { header: intentHeaders(key) }, body }));

export const startCase = (level: "2" | "3", key: string) =>
  api.call(
    api.client.POST("/kyc/{level}/start", {
      params: { header: intentHeaders(key), path: { level } },
    }),
  );

/** What a new level or case makes stale. */
export function useRefreshIdentity() {
  const qc = useQueryClient();
  return useCallback(
    () =>
      Promise.all(
        [meKey, kycKeys.status, kycKeys.limits, walletKeys.wallet, walletKeys.pockets].map(
          (queryKey) => qc.invalidateQueries({ queryKey }),
        ),
      ),
    [qc],
  );
}
