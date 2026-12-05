import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Inject,
  Param,
  Post,
  Query,
  Req,
} from "@nestjs/common";
import type { FastifyRequest } from "fastify";
import type { z } from "zod";
import { originOf } from "../identity/http-helpers";
import { Endpoint, Mutation, NoIdempotency } from "../platform/http/decorators";
import { CurrentStaff, RequirePermission, type StaffContext } from "../staff/staff.decorators";
import {
  revealBody,
  revealResponse,
  revokeSessionsBody,
  revokeSessionsResponse,
  sessionParams,
  sessionsResponse,
  userDetailResponse,
  userParams,
  usersQuery,
  usersResponse,
  userTransactionsQuery,
  userTransactionsResponse,
} from "./support.schemas";
import { SupportUsersService } from "./users.service";

/** Customers as staff see them: masked by default, full values only through `reveal`. */
@Controller("admin/users")
export class SupportUsersController {
  constructor(@Inject(SupportUsersService) private readonly users: SupportUsersService) {}

  @Get()
  @RequirePermission("users.read")
  @Endpoint({
    summary:
      "Find a customer by mobile number, national ID, user id or transaction reference (a reference also needs tx.read)",
    tags: ["admin-users"],
    query: usersQuery,
    response: { schema: usersResponse },
  })
  search(@Query() query: z.output<typeof usersQuery>, @CurrentStaff() staff: StaffContext) {
    return this.users.search(query, staff);
  }

  @Get(":id")
  @RequirePermission("users.read")
  @Endpoint({
    summary:
      "Everything about one customer; transactions, cases and activity need their own permission",
    tags: ["admin-users"],
    params: userParams,
    response: { schema: userDetailResponse },
  })
  detail(@Param("id") id: string, @CurrentStaff() staff: StaffContext) {
    return this.users.detail(id, staff);
  }

  @Get(":id/transactions")
  @RequirePermission("users.read", "tx.read")
  @Endpoint({
    summary: "A customer's transactions, newest first",
    tags: ["admin-users"],
    params: userParams,
    query: userTransactionsQuery,
    response: { schema: userTransactionsResponse },
  })
  transactions(@Param("id") id: string, @Query() query: z.output<typeof userTransactionsQuery>) {
    return this.users.userTransactions(id, query);
  }

  /** POST so that the field and the reason travel in the body, and so the call passes the CSRF check. */
  @Post(":id/reveal")
  @HttpCode(200)
  @RequirePermission("users.read", "users.pii.reveal")
  @NoIdempotency(
    "The response carries personal data that must never be stored for replay; a repeat is another audited read",
  )
  @Endpoint({
    summary: "Show one masked field in full; the reason is written to the audit log",
    tags: ["admin-users"],
    params: userParams,
    body: revealBody,
    response: { schema: revealResponse },
  })
  reveal(
    @Param("id") id: string,
    @Body() body: z.output<typeof revealBody>,
    @CurrentStaff() staff: StaffContext,
    @Req() req: FastifyRequest,
  ) {
    return this.users.reveal(id, body, staff, originOf(req));
  }

  @Get(":id/sessions")
  @RequirePermission("users.read")
  @Endpoint({
    summary: "A customer's live sessions",
    tags: ["admin-users"],
    params: userParams,
    response: { schema: sessionsResponse },
  })
  sessions(@Param("id") id: string) {
    return this.users.listSessions(id);
  }

  @Delete(":id/sessions")
  @HttpCode(200)
  @RequirePermission("users.read", "users.sessions.revoke")
  @Mutation()
  @Endpoint({
    summary: "Sign a customer out everywhere (does not suspend the account)",
    tags: ["admin-users"],
    params: userParams,
    body: revokeSessionsBody,
    response: { schema: revokeSessionsResponse },
  })
  revokeAll(
    @Param("id") id: string,
    @Body() body: z.output<typeof revokeSessionsBody>,
    @CurrentStaff() staff: StaffContext,
    @Req() req: FastifyRequest,
  ) {
    return this.users.revokeSessions(id, null, body.reason, staff, originOf(req));
  }

  @Delete(":id/sessions/:sessionId")
  @HttpCode(200)
  @RequirePermission("users.read", "users.sessions.revoke")
  @Mutation()
  @Endpoint({
    summary: "End one of a customer's sessions",
    tags: ["admin-users"],
    params: sessionParams,
    body: revokeSessionsBody,
    response: { schema: revokeSessionsResponse },
  })
  revokeOne(
    @Param("id") id: string,
    @Param("sessionId") sessionId: string,
    @Body() body: z.output<typeof revokeSessionsBody>,
    @CurrentStaff() staff: StaffContext,
    @Req() req: FastifyRequest,
  ) {
    return this.users.revokeSessions(id, sessionId, body.reason, staff, originOf(req));
  }
}
