import {
  Body,
  Controller,
  Get,
  HttpCode,
  Inject,
  Param,
  Post,
  Query,
  Redirect,
  Req,
  Res,
} from "@nestjs/common";
import type { FastifyReply, FastifyRequest } from "fastify";
import type { z } from "zod";
import { CurrentUser, type AuthContext } from "../../identity/current-user";
import { originOf } from "../../identity/http-helpers";
import { Endpoint, IDEMPOTENCY_HEADER, Mutation, Public } from "../../platform/http/decorators";
import {
  createTopupBody,
  createTopupResponse,
  pspCallbackQuery,
  topupParams,
  topupView,
} from "./topup.schemas";
import { TopupService } from "./topup.service";

@Controller("topups")
export class TopupController {
  constructor(@Inject(TopupService) private readonly topups: TopupService) {}

  /** The amount and pocket are the request; whether it is allowed and what gets credited are ours. */
  @Post()
  @HttpCode(201)
  @Mutation()
  @Endpoint({
    summary: "Start a top-up: records it and returns the gateway's payment page",
    tags: ["topups"],
    body: createTopupBody,
    response: {
      status: 201,
      description: "Send the browser to redirectUrl",
      schema: createTopupResponse,
    },
  })
  create(
    @CurrentUser() user: AuthContext,
    @Body() body: z.output<typeof createTopupBody>,
    @Req() req: FastifyRequest,
  ) {
    // The idempotency interceptor has already required and checked the header.
    const key = String(req.headers[IDEMPOTENCY_HEADER]).toLowerCase();
    return this.topups.start(user, body, key, originOf(req));
  }

  @Get(":id")
  @Endpoint({
    summary: "A top-up and where it stands (poll this after the gateway)",
    tags: ["topups"],
    params: topupParams,
    response: { schema: topupView },
  })
  get(@CurrentUser() user: AuthContext, @Param("id") id: string) {
    return this.topups.get(user, id);
  }
}

@Controller("psp")
export class PspCallbackController {
  constructor(@Inject(TopupService) private readonly topups: TopupService) {}

  @Get("callback")
  @Public(
    "The gateway redirects the payer's browser here; a SameSite=Strict cookie does not come along",
  )
  @Redirect()
  @Endpoint({
    summary: "Where the payment gateway sends the browser back; verifies server-to-server",
    tags: ["topups"],
    query: pspCallbackQuery,
    response: { status: 303, description: "Redirects to the app's /topup/return" },
  })
  async callback(
    @Query() query: z.output<typeof pspCallbackQuery>,
    @Res({ passthrough: true }) reply: FastifyReply,
  ) {
    void reply.header("cache-control", "no-store");
    return {
      url: await this.topups.handleCallback(query.Authority, query.Status),
      statusCode: 303,
    };
  }
}
