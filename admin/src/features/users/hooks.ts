"use client";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback } from "react";
import { api, CSRF_PLACEHOLDER } from "@/lib/api/client";
import type { RevealField } from "@/lib/api/types";

export const USERS_KEY = ["admin", "users"] as const;
export const userKey = (id: string) => [...USERS_KEY, "detail", id] as const;

/** Customers matching `term`, or the newest ones (paged by `cursor`) when it is empty. */
export function useUsers(term: string, cursor: string | undefined, enabled: boolean) {
  return useQuery({
    queryKey: [...USERS_KEY, "list", term, term ? null : (cursor ?? null)],
    queryFn: () =>
      api.call(
        api.client.GET("/admin/users", {
          params: { query: term ? { q: term } : cursor ? { cursor } : {} },
        }),
      ),
    enabled,
    retry: false,
  });
}

export function useUser(id: string, enabled: boolean) {
  return useQuery({
    queryKey: userKey(id),
    queryFn: () => api.call(api.client.GET("/admin/users/{id}", { params: { path: { id } } })),
    enabled,
    retry: false,
  });
}

export function useUserTransactions(id: string, cursor: string | undefined, enabled: boolean) {
  return useQuery({
    queryKey: [...userKey(id), "transactions", cursor ?? null],
    queryFn: () =>
      api.call(
        api.client.GET("/admin/users/{id}/transactions", {
          params: { path: { id }, query: cursor ? { cursor } : {} },
        }),
      ),
    enabled,
    retry: false,
  });
}

/**
 * Asks for one field in full. Deliberately not a query or a mutation: React Query would keep the answer in
 * its cache, and a revealed value must live no longer than the component that shows it.
 */
export function useReveal(userId: string) {
  const qc = useQueryClient();
  return useCallback(
    async (field: RevealField, reason: string, bankAccountId?: string): Promise<string> => {
      const res = await api.call(
        api.client.POST("/admin/users/{id}/reveal", {
          params: { path: { id: userId }, header: CSRF_PLACEHOLDER },
          body: { field, reason, ...(bankAccountId ? { bankAccountId } : {}) },
        }),
      );
      // The reveal is now part of the customer's history.
      void qc.invalidateQueries({ queryKey: userKey(userId), exact: true });
      return res.value;
    },
    [qc, userId],
  );
}

/** Ends one session (`sessionId`) or all of them. */
export function useRevokeSessions(userId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: { sessionId: string | null; reason: string; key: string }) => {
      const header = { ...CSRF_PLACEHOLDER, "idempotency-key": v.key };
      const body = { reason: v.reason };
      return api.call(
        v.sessionId
          ? api.client.DELETE("/admin/users/{id}/sessions/{sessionId}", {
              params: { path: { id: userId, sessionId: v.sessionId }, header },
              body,
            })
          : api.client.DELETE("/admin/users/{id}/sessions", {
              params: { path: { id: userId }, header },
              body,
            }),
      );
    },
    onSettled: () => qc.invalidateQueries({ queryKey: userKey(userId) }),
  });
}
