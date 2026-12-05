"use client";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import { api } from "@/lib/api/client";
import type { Asset, Pocket } from "@/lib/api/types";

/**
 * The customer's money as the server reports it (read only). Totals, values and what may be done with a
 * holding are all in the answers; nothing is derived from them here beyond display.
 */
export const walletKeys = {
  assets: ["assets"] as const,
  wallet: ["wallet"] as const,
  pockets: ["pockets"] as const,
  transactions: ["transactions"] as const,
};

export const useAssets = () =>
  useQuery({
    queryKey: walletKeys.assets,
    queryFn: async () => (await api.call(api.client.GET("/assets"))).assets,
    staleTime: 5 * 60_000,
  });

export const useWallet = () =>
  useQuery({
    queryKey: walletKeys.wallet,
    queryFn: () => api.call(api.client.GET("/wallet")),
  });

export const usePockets = () =>
  useQuery({
    queryKey: walletKeys.pockets,
    queryFn: async () => (await api.call(api.client.GET("/pockets"))).pockets,
  });

export interface TransactionFilter {
  assetId?: string;
  pocketId?: string;
  limit?: number;
}

/** Newest first, one page at a time (the server's cursor). */
export function useTransactions(filter: TransactionFilter = {}) {
  return useInfiniteQuery({
    queryKey: [...walletKeys.transactions, "list", filter] as const,
    queryFn: ({ pageParam }) =>
      api.call(
        api.client.GET("/transactions", {
          params: { query: { ...filter, ...(pageParam ? { cursor: pageParam } : {}) } },
        }),
      ),
    initialPageParam: "",
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    select: (data) => data.pages.flatMap((p) => p.items),
  });
}

export const useTransaction = (ref: string) =>
  useQuery({
    queryKey: [...walletKeys.transactions, "one", ref] as const,
    queryFn: () => api.call(api.client.GET("/transactions/{ref}", { params: { path: { ref } } })),
  });

/** Names behind the ids in holdings and transaction entries. */
export interface Lookup {
  asset: (id: string) => Asset | undefined;
  pocket: (id: string) => Pocket | undefined;
}

export const makeLookup = (assets: readonly Asset[], pockets: readonly Pocket[]): Lookup => {
  const a = new Map(assets.map((x) => [x.id, x]));
  const p = new Map(pockets.map((x) => [x.id, x]));
  return { asset: (id) => a.get(id), pocket: (id) => p.get(id) };
};

export function useLookup() {
  const assets = useAssets();
  const pockets = usePockets();
  const lookup = useMemo(
    () => (assets.data && pockets.data ? makeLookup(assets.data, pockets.data) : undefined),
    [assets.data, pockets.data],
  );
  return {
    data: lookup,
    error: assets.error ?? pockets.error,
    isFetching: assets.isFetching || pockets.isFetching,
    refetch: () => {
      void assets.refetch();
      void pockets.refetch();
    },
  };
}
