"use client";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { api, CSRF_PLACEHOLDER } from "@/lib/api/client";
import { ME_KEY } from "@/features/auth/hooks";

/** Replaces the member's password. The API ends their other sessions; this one stays. */
export function useChangePassword() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: { currentPassword: string; newPassword: string }) =>
      api.call(
        api.client.POST("/admin/me/password", { params: { header: CSRF_PLACEHOLDER }, body }),
      ),
    onSuccess: () => qc.invalidateQueries({ queryKey: ME_KEY }),
  });
}

/** Replaces the recovery codes (needs a fresh re-auth: wrap the call in `useWithReauth`). */
export function useRegenerateRecoveryCodes() {
  return useMutation({
    mutationFn: () =>
      api.call(
        api.client.POST("/admin/me/recovery-codes", { params: { header: CSRF_PLACEHOLDER } }),
      ),
  });
}
