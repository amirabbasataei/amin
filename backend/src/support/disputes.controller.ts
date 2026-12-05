import {
  Body,
  Controller,
  Get,
  HttpCode,
  Inject,
  Param,
  Post,
  Put,
  Query,
  Req,
} from "@nestjs/common";
import type { FastifyRequest } from "fastify";
import type { z } from "zod";
import { originOf } from "../identity/http-helpers";
import { Endpoint, Mutation } from "../platform/http/decorators";
import { CurrentStaff, RequirePermission, type StaffContext } from "../staff/staff.decorators";
import { DisputesService } from "./disputes.service";
import {
  assignBody,
  assigneesResponse,
  changeStatusBody,
  createDisputeBody,
  disputeDetailResponse,
  disputeParams,
  disputesQuery,
  disputesResponse,
  noteBody,
} from "./support.schemas";

const tags = ["admin-disputes"];

@Controller("admin/disputes")
export class DisputesController {
  constructor(@Inject(DisputesService) private readonly disputes: DisputesService) {}

  @Get()
  @RequirePermission("disputes.read")
  @Endpoint({
    summary: "The queue of cases, newest first",
    tags,
    query: disputesQuery,
    response: { schema: disputesResponse },
  })
  list(@Query() query: z.output<typeof disputesQuery>, @CurrentStaff() staff: StaffContext) {
    return this.disputes.list(query, staff.staffId);
  }

  @Get("assignees")
  @RequirePermission("disputes.manage")
  @Endpoint({
    summary: "Staff members a case can be assigned to",
    tags,
    response: { schema: assigneesResponse },
  })
  assignees() {
    return this.disputes.assignees();
  }

  @Get(":id")
  @RequirePermission("disputes.read")
  @Endpoint({
    summary: "One case with its history and the status changes it allows",
    tags,
    params: disputeParams,
    response: { schema: disputeDetailResponse },
  })
  detail(@Param("id") id: string) {
    return this.disputes.detail(id);
  }

  @Post()
  @RequirePermission("disputes.manage")
  @Mutation()
  @Endpoint({
    summary: "Open a case for a customer",
    tags,
    body: createDisputeBody,
    response: { status: 201, description: "Opened", schema: disputeDetailResponse },
  })
  open(
    @Body() body: z.output<typeof createDisputeBody>,
    @CurrentStaff() staff: StaffContext,
    @Req() req: FastifyRequest,
  ) {
    return this.disputes.open(body, staff, originOf(req));
  }

  @Post(":id/status")
  @HttpCode(200)
  @RequirePermission("disputes.manage")
  @Mutation()
  @Endpoint({
    summary: "Move a case along its workflow",
    tags,
    params: disputeParams,
    body: changeStatusBody,
    response: { schema: disputeDetailResponse },
  })
  changeStatus(
    @Param("id") id: string,
    @Body() body: z.output<typeof changeStatusBody>,
    @CurrentStaff() staff: StaffContext,
    @Req() req: FastifyRequest,
  ) {
    return this.disputes.changeStatus(id, body, staff, originOf(req));
  }

  @Put(":id/assignee")
  @HttpCode(200)
  @RequirePermission("disputes.manage")
  @Mutation()
  @Endpoint({
    summary: "Assign or unassign a case",
    tags,
    params: disputeParams,
    body: assignBody,
    response: { schema: disputeDetailResponse },
  })
  assign(
    @Param("id") id: string,
    @Body() body: z.output<typeof assignBody>,
    @CurrentStaff() staff: StaffContext,
    @Req() req: FastifyRequest,
  ) {
    return this.disputes.assign(id, body.assigneeId, staff, originOf(req));
  }

  @Post(":id/notes")
  @RequirePermission("disputes.manage")
  @Mutation()
  @Endpoint({
    summary: "Add an internal note, or a message for the customer",
    tags,
    params: disputeParams,
    body: noteBody,
    response: { status: 201, description: "Added", schema: disputeDetailResponse },
  })
  addNote(
    @Param("id") id: string,
    @Body() body: z.output<typeof noteBody>,
    @CurrentStaff() staff: StaffContext,
    @Req() req: FastifyRequest,
  ) {
    return this.disputes.addNote(id, body, staff, originOf(req));
  }
}
