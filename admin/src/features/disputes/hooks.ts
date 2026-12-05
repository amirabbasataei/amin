"use client";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, CSRF_PLACEHOLDER } from "@/lib/api/client";
import type {
  ChangeStatusBody,
  DisputeStatus,
  DisputeVisibility,
  OpenDisputeBody,
} from "@/lib/api/types";
import { USERS_KEY } from "@/features/users/hooks";

export const DISPUTES_KEY = ["admin", "disputes"] as const;

export interface DisputeQuery {
  status?: DisputeStatus | "active";
  assignee?: "me" | "none";
  cursor?: string;
}

export function useDisputes(query: DisputeQuery, enabled: boolean) {
  return useQuery({
    queryKey: [...DISPUTES_KEY, "list", query],
    queryFn: () => api.call(api.client.GET("/admin/disputes", { params: { query } })),
    enabled,
    retry: false,
  });
}

export function useDispute(id: string, enabled: boolean) {
  return useQuery({
    queryKey: [...DISPUTES_KEY, "detail", id],
    queryFn: () => api.call(api.client.GET("/admin/disputes/{id}", { params: { path: { id } } })),
    enabled,
    retry: false,
  });
}

export function useAssignees(enabled: boolean) {
  return useQuery({
    queryKey: [...DISPUTES_KEY, "assignees"],
    queryFn: () => api.call(api.client.GET("/admin/disputes/assignees")),
    enabled,
    retry: false,
  });
}

/** Everything that shows cases is read again after a change (also after a refused one: it may be stale). */
function useRefresh() {
  const qc = useQueryClient();
  return () => {
    void qc.invalidateQueries({ queryKey: DISPUTES_KEY });
    void qc.invalidateQueries({ queryKey: USERS_KEY });
  };
}

const header = (key: string) => ({ ...CSRF_PLACEHOLDER, "idempotency-key": key });

export function useOpenDispute() {
  const refresh = useRefresh();
  return useMutation({
    mutationFn: (v: { body: OpenDisputeBody; key: string }) =>
      api.call(
        api.client.POST("/admin/disputes", { params: { header: header(v.key) }, body: v.body }),
      ),
    onSettled: refresh,
  });
}

export function useChangeStatus(id: string) {
  const refresh = useRefresh();
  return useMutation({
    mutationFn: (v: { body: ChangeStatusBody; key: string }) =>
      api.call(
        api.client.POST("/admin/disputes/{id}/status", {
          params: { path: { id }, header: header(v.key) },
          body: v.body,
        }),
      ),
    onSettled: refresh,
  });
}

export function useAssign(id: string) {
  const refresh = useRefresh();
  return useMutation({
    mutationFn: (v: { assigneeId: string | null; key: string }) =>
      api.call(
        api.client.PUT("/admin/disputes/{id}/assignee", {
          params: { path: { id }, header: header(v.key) },
          body: { assigneeId: v.assigneeId },
        }),
      ),
    onSettled: refresh,
  });
}

export function useAddNote(id: string) {
  const refresh = useRefresh();
  return useMutation({
    mutationFn: (v: { body: string; visibility: DisputeVisibility; key: string }) =>
      api.call(
        api.client.POST("/admin/disputes/{id}/notes", {
          params: { path: { id }, header: header(v.key) },
          body: { body: v.body, visibility: v.visibility },
        }),
      ),
    onSettled: refresh,
  });
}
