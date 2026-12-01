"use client";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, CSRF_PLACEHOLDER } from "@/lib/api/client";
import type { Me } from "@/lib/api/types";

export const ME_KEY = ["admin", "me"] as const;

/** The signed-in staff member and their permissions: the source of truth for what the UI shows. */
export function useMe(enabled = true) {
  return useQuery({
    queryKey: ME_KEY,
    queryFn: () => api.call(api.client.GET("/admin/me")),
    enabled,
    retry: false,
    staleTime: 15_000,
  });
}

export const can = (me: Me | undefined, permission: string) =>
  Boolean(me?.permissions.includes(permission));

/** Step 1: password. The server answers which second step comes next. */
export function useLogin() {
  return useMutation({
    mutationFn: async (body: { login: string; password: string }) => {
      const res = await api.call(
        api.client.POST("/admin/auth/login", { params: { header: CSRF_PLACEHOLDER }, body }),
      );
      api.setCsrfToken(res.csrfToken);
      return res;
    },
  });
}

/** Step 2: authenticator code or a recovery code. */
export function useTotp() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (code: string) => {
      const res = await api.call(
        api.client.POST("/admin/auth/totp", {
          params: { header: CSRF_PLACEHOLDER },
          body: { code },
        }),
      );
      api.setCsrfToken(res.csrfToken);
      return res;
    },
    onSuccess: () => qc.removeQueries({ queryKey: ME_KEY }),
  });
}

export function useEnrollStart() {
  return useMutation({
    mutationFn: () =>
      api.call(api.client.POST("/admin/auth/enroll", { params: { header: CSRF_PLACEHOLDER } })),
  });
}

export function useEnrollConfirm() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (code: string) => {
      const res = await api.call(
        api.client.POST("/admin/auth/enroll/confirm", {
          params: { header: CSRF_PLACEHOLDER },
          body: { code },
        }),
      );
      api.setCsrfToken(res.csrfToken);
      return res;
    },
    onSuccess: () => qc.removeQueries({ queryKey: ME_KEY }),
  });
}

/** Ends the session on the server, then drops everything cached for this member. */
export function useLogout() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () =>
      api.call(api.client.POST("/admin/auth/logout", { params: { header: CSRF_PLACEHOLDER } })),
    onSettled: () => {
      api.clearCsrfToken();
      qc.clear();
    },
  });
}

/** Opens the five-minute re-authentication window with a fresh code. */
export function useReauthRequest() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (code: string) =>
      api.call(
        api.client.POST("/admin/auth/reauth", {
          params: { header: CSRF_PLACEHOLDER },
          body: { code },
        }),
      ),
    onSuccess: () => qc.invalidateQueries({ queryKey: ME_KEY }),
  });
}
