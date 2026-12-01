"use client";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, CSRF_PLACEHOLDER } from "@/lib/api/client";
import type { CreateStaffBody, RoleId } from "@/lib/api/types";

const STAFF_KEY = ["admin", "staff"] as const;
const ROLES_KEY = ["admin", "roles"] as const;

export function useStaffList(enabled: boolean) {
  return useQuery({
    queryKey: STAFF_KEY,
    queryFn: () => api.call(api.client.GET("/admin/staff")),
    enabled,
    retry: false,
  });
}

export function useRoles(enabled: boolean) {
  return useQuery({
    queryKey: ROLES_KEY,
    queryFn: () => api.call(api.client.GET("/admin/roles")),
    enabled,
    retry: false,
    staleTime: 5 * 60_000,
  });
}

/** `POST /admin/staff` carries a password, so the API does not take an idempotency key here. */
export function useCreateStaff() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: CreateStaffBody) =>
      api.call(api.client.POST("/admin/staff", { params: { header: CSRF_PLACEHOLDER }, body })),
    onSuccess: () => qc.invalidateQueries({ queryKey: STAFF_KEY }),
  });
}

export function useSetStaffStatus() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: { id: string; status: "active" | "disabled"; key: string }) =>
      api.call(
        api.client.PATCH("/admin/staff/{id}", {
          params: {
            path: { id: v.id },
            header: { ...CSRF_PLACEHOLDER, "idempotency-key": v.key },
          },
          body: { status: v.status },
        }),
      ),
    onSuccess: () => qc.invalidateQueries({ queryKey: STAFF_KEY }),
  });
}

export function useChangeRole() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: { id: string; roleId: RoleId; key: string }) =>
      api.call(
        api.client.PUT("/admin/staff/{id}/role", {
          params: {
            path: { id: v.id },
            header: { ...CSRF_PLACEHOLDER, "idempotency-key": v.key },
          },
          body: { roleId: v.roleId },
        }),
      ),
    onSuccess: () => qc.invalidateQueries({ queryKey: STAFF_KEY }),
  });
}
