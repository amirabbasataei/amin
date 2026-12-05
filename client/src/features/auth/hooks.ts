"use client";
import { useMutation, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import type { Me } from "@/lib/api/types";
import { fetchMe, logout, passkeyApi, verifyOtp } from "./api";
import { signInWithPasskey } from "./passkey";

export const meKey = ["me"] as const;

/** The signed-in customer, as the server says. A 401 is the answer "nobody" (see `AppShell`, `LoginGate`). */
export function useMe(options: { enabled?: boolean; refetchOnWindowFocus?: boolean } = {}) {
  return useQuery({ queryKey: meKey, queryFn: fetchMe, ...options });
}

/** Starts a fresh cache for the customer who just signed in. */
function adopt(qc: QueryClient, me: Me) {
  qc.removeQueries({ predicate: (q) => q.queryKey[0] !== meKey[0] });
  qc.setQueryData(meKey, me);
}

export function useVerifyOtp() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: { phone: string; code: string }) => verifyOtp(input.phone, input.code),
    onSuccess: (me) => adopt(qc, me),
  });
}

export function usePasskeySignIn() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      await signInWithPasskey(passkeyApi);
      return fetchMe();
    },
    onSuccess: (me) => adopt(qc, me),
  });
}

export const useLogout = () => useMutation({ mutationFn: logout });
