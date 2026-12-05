import type { AdminPaths } from "@amin/contracts";

type SuccessStatus = 200 | 201;

/** The JSON body of a successful answer of `METHOD path`, from the generated contract. */
export type ResponseBody<
  P extends keyof AdminPaths,
  M extends keyof AdminPaths[P],
> = AdminPaths[P][M] extends { responses: infer R }
  ? {
      [S in keyof R & SuccessStatus]: R[S] extends { content: { "application/json": infer B } }
        ? B
        : never;
    }[keyof R & SuccessStatus]
  : never;

/** The JSON request body of `METHOD path`. */
export type RequestBody<
  P extends keyof AdminPaths,
  M extends keyof AdminPaths[P],
> = AdminPaths[P][M] extends { requestBody: { content: { "application/json": infer B } } }
  ? B
  : never;

export type Me = ResponseBody<"/admin/me", "get">;
export type StaffMember = ResponseBody<"/admin/staff/{id}", "get">;
export type RoleList = ResponseBody<"/admin/roles", "get">;
export type Role = RoleList["roles"][number];
export type CreateStaffBody = RequestBody<"/admin/staff", "post">;
export type RoleId = CreateStaffBody["roleId"];

export type UserList = ResponseBody<"/admin/users", "get">;
export type UserListItem = UserList["items"][number];
export type UserDetail = ResponseBody<"/admin/users/{id}", "get">;
export type UserSession = UserDetail["sessions"][number];
export type UserTransactions = ResponseBody<"/admin/users/{id}/transactions", "get">;
export type RevealBody = RequestBody<"/admin/users/{id}/reveal", "post">;
export type RevealField = RevealBody["field"];
export type AdminTransaction = ResponseBody<"/admin/transactions/{ref}", "get">;
export type DisputeList = ResponseBody<"/admin/disputes", "get">;
export type DisputeSummary = DisputeList["items"][number];
export type DisputeDetail = ResponseBody<"/admin/disputes/{id}", "get">;
export type DisputeStatus = DisputeSummary["status"];
export type DisputeCategory = DisputeSummary["category"];
export type DisputeVisibility = DisputeDetail["events"][number]["visibility"];
export type OpenDisputeBody = RequestBody<"/admin/disputes", "post">;
export type ChangeStatusBody = RequestBody<"/admin/disputes/{id}/status", "post">;
