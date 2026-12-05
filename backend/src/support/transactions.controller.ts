import { Controller, Get, Inject, Param } from "@nestjs/common";
import { Endpoint } from "../platform/http/decorators";
import { CurrentStaff, RequirePermission, type StaffContext } from "../staff/staff.decorators";
import { adminTransactionParams, adminTransactionResponse } from "./support.schemas";
import { SupportTransactionsService } from "./transactions.service";

@Controller("admin/transactions")
export class SupportTransactionsController {
  constructor(
    @Inject(SupportTransactionsService) private readonly transactions: SupportTransactionsService,
  ) {}

  @Get(":ref")
  @RequirePermission("tx.read")
  @Endpoint({
    summary: "A transaction by reference: both sides of its postings and its operation (read-only)",
    tags: ["admin-transactions"],
    params: adminTransactionParams,
    response: { schema: adminTransactionResponse },
  })
  get(@Param("ref") ref: string, @CurrentStaff() staff: StaffContext) {
    return this.transactions.get(ref, staff);
  }
}
