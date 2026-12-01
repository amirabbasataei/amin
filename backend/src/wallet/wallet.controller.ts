import {
  Body,
  Controller,
  Get,
  HttpCode,
  Inject,
  Param,
  Patch,
  Post,
  Query,
  Req,
} from "@nestjs/common";
import type { FastifyRequest } from "fastify";
import type { z } from "zod";
import { CurrentUser, type AuthContext } from "../identity/current-user";
import { originOf } from "../identity/http-helpers";
import { RequireStepUp } from "../identity/step-up";
import { Endpoint, Mutation } from "../platform/http/decorators";
import { PocketsService } from "./pockets.service";
import { TransactionsService } from "./transactions.service";
import {
  assetsResponse,
  createPocketBody,
  lockPocketBody,
  patchPocketBody,
  pocketParams,
  pocketView,
  pocketsResponse,
  transactionParams,
  transactionView,
  transactionsQuery,
  transactionsResponse,
  walletResponse,
} from "./wallet.schemas";
import { WalletService } from "./wallet.service";

@Controller()
export class WalletController {
  constructor(@Inject(WalletService) private readonly wallet: WalletService) {}

  /** Display data only: decimals, names and the rules the UI explains. Prices never travel here. */
  @Get("assets")
  @Endpoint({
    summary: "The asset catalog with its current rules",
    tags: ["wallet"],
    response: { schema: assetsResponse },
  })
  assets() {
    return this.wallet.assets();
  }

  /** Totals are computed here, never by the client; each holding says what may be done with it. */
  @Get("wallet")
  @Endpoint({
    summary: "Holdings, totals and allowed actions",
    tags: ["wallet"],
    response: { schema: walletResponse },
  })
  getWallet(@CurrentUser() user: AuthContext) {
    return this.wallet.wallet(user);
  }
}

@Controller("pockets")
export class PocketsController {
  constructor(
    @Inject(WalletService) private readonly wallet: WalletService,
    @Inject(PocketsService) private readonly pockets: PocketsService,
  ) {}

  @Get()
  @Endpoint({
    summary: "The customer's pockets",
    tags: ["wallet"],
    response: { schema: pocketsResponse },
  })
  list(@CurrentUser() user: AuthContext) {
    return this.wallet.pockets(user);
  }

  @Post()
  @HttpCode(201)
  @Mutation()
  @Endpoint({
    summary: "Create a goal pocket",
    tags: ["wallet"],
    body: createPocketBody,
    response: { status: 201, description: "The new pocket", schema: pocketView },
  })
  create(
    @CurrentUser() user: AuthContext,
    @Body() body: z.output<typeof createPocketBody>,
    @Req() req: FastifyRequest,
  ) {
    return this.pockets.create(user, body, originOf(req));
  }

  @Patch(":id")
  @Mutation()
  @Endpoint({
    summary: "Change a goal pocket's name, colour, icon or goal",
    tags: ["wallet"],
    params: pocketParams,
    body: patchPocketBody,
    response: { description: "The updated pocket", schema: pocketView },
  })
  update(
    @CurrentUser() user: AuthContext,
    @Param("id") id: string,
    @Body() body: z.output<typeof patchPocketBody>,
    @Req() req: FastifyRequest,
  ) {
    return this.pockets.update(user, id, body, originOf(req));
  }

  /** Irreversible: the pocket's money cannot leave before `until`, and no route lifts or shortens the lock. */
  @Post(":id/lock")
  @HttpCode(200)
  @Mutation()
  @RequireStepUp("pocket_lock")
  @Endpoint({
    summary: "Lock a goal pocket until a date (irreversible; needs step-up)",
    tags: ["wallet"],
    params: pocketParams,
    body: lockPocketBody,
    response: { description: "The locked pocket", schema: pocketView },
  })
  lock(
    @CurrentUser() user: AuthContext,
    @Param("id") id: string,
    @Body() body: z.output<typeof lockPocketBody>,
    @Req() req: FastifyRequest,
  ) {
    return this.pockets.lock(user, id, new Date(body.until), originOf(req));
  }
}

@Controller("transactions")
export class TransactionsController {
  constructor(@Inject(TransactionsService) private readonly transactions: TransactionsService) {}

  @Get()
  @Endpoint({
    summary: "The customer's transactions, newest first",
    tags: ["wallet"],
    query: transactionsQuery,
    response: { schema: transactionsResponse },
  })
  list(@CurrentUser() user: AuthContext, @Query() query: z.output<typeof transactionsQuery>) {
    return this.transactions.list(user, query);
  }

  @Get(":ref")
  @Endpoint({
    summary: "One transaction by its reference",
    tags: ["wallet"],
    params: transactionParams,
    response: { schema: transactionView },
  })
  get(@CurrentUser() user: AuthContext, @Param("ref") ref: string) {
    return this.transactions.get(user, ref);
  }
}
