"use client";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback } from "react";
import { walletKeys } from "@/features/wallet/hooks";
import { api, intentHeaders } from "@/lib/api/client";

export const bankKeys = { list: ["bank-accounts"] as const };

export const useBankAccounts = () =>
  useQuery({
    queryKey: bankKeys.list,
    queryFn: async () => (await api.call(api.client.GET("/bank-accounts"))).bankAccounts,
  });

/** The server asks the bank who owns the IBAN; only the customer's own account is kept. */
export const addBankAccount = (iban: string, key: string) =>
  api.call(
    api.client.POST("/bank-accounts", {
      params: { header: intentHeaders(key) },
      body: { iban },
    }),
  );

/** The server asks for a step-up first. */
export const removeBankAccount = (id: string, key: string) =>
  api.call(
    api.client.DELETE("/bank-accounts/{id}", {
      params: { header: intentHeaders(key), path: { id } },
    }),
  );

export function useRefreshBankAccounts() {
  const qc = useQueryClient();
  return useCallback(
    () =>
      Promise.all([
        qc.invalidateQueries({ queryKey: bankKeys.list }),
        // What may be withdrawn depends on having an account.
        qc.invalidateQueries({ queryKey: walletKeys.wallet }),
      ]),
    [qc],
  );
}
