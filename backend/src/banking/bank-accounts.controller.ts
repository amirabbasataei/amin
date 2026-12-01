import { Body, Controller, Delete, Get, HttpCode, Inject, Param, Post, Req } from "@nestjs/common";
import type { FastifyRequest } from "fastify";
import type { z } from "zod";
import { CurrentUser, type AuthContext } from "../identity/current-user";
import { originOf } from "../identity/http-helpers";
import { RequireStepUp } from "../identity/step-up";
import {
  bankAccountBody,
  bankAccountParams,
  bankAccountsResponse,
  bankAccountView,
} from "../kyc/kyc.schemas";
import { Endpoint, Mutation } from "../platform/http/decorators";
import { BankAccountsService } from "./bank-accounts.service";

@Controller("bank-accounts")
export class BankAccountsController {
  constructor(@Inject(BankAccountsService) private readonly accounts: BankAccountsService) {}

  @Get()
  @Endpoint({
    summary: "The signed-in customer's verified bank accounts",
    tags: ["bank-accounts"],
    response: { schema: bankAccountsResponse },
  })
  async list(@CurrentUser() user: AuthContext) {
    return { bankAccounts: await this.accounts.list(user.userId) };
  }

  /**
   * The server asks the bank who owns the IBAN and keeps it only if that is the customer's verified
   * name. There is no way to say "this one is verified".
   */
  @Post()
  @HttpCode(201)
  @Mutation()
  @Endpoint({
    summary: "Add a bank account (IBAN) after an owner inquiry",
    tags: ["bank-accounts"],
    body: bankAccountBody,
    response: { status: 201, description: "Added and verified", schema: bankAccountView },
  })
  add(
    @CurrentUser() user: AuthContext,
    @Body() body: z.output<typeof bankAccountBody>,
    @Req() req: FastifyRequest,
  ) {
    return this.accounts.add(user.userId, body.iban, originOf(req));
  }

  @Delete(":id")
  @HttpCode(204)
  @RequireStepUp("bank_account")
  @Mutation()
  @Endpoint({
    summary: "Remove a bank account",
    tags: ["bank-accounts"],
    params: bankAccountParams,
    response: { status: 204, description: "Removed" },
  })
  async remove(
    @CurrentUser() user: AuthContext,
    @Param("id") id: string,
    @Req() req: FastifyRequest,
  ) {
    await this.accounts.remove(user.userId, id, originOf(req));
  }
}
