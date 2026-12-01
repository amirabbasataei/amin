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
