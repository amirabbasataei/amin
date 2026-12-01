import { Body, Controller, Get, HttpCode, Module, Param, Post, Query } from "@nestjs/common";
import { z } from "zod";
import { CurrentUser, type AuthContext } from "../src/identity/current-user";
import { RequireStepUp } from "../src/identity/step-up";
import { InsufficientFundsError } from "../src/ledger/ledger.rules";
import { DomainError } from "../src/platform/errors/domain-error";
import {
  Endpoint,
  Mutation,
  NoIdempotency,
  Public,
  SkipCsrf,
} from "../src/platform/http/decorators";

/** Routes that exist only in tests, to exercise the platform without any real feature. */
export class TestState {
  executions = 0;
  failuresLeft = 0;
  gate: Promise<void> | undefined;
}
export const testState = new TestState();

const echoBody = z.object({
  amount: z.string().regex(/^\d+$/),
  note: z.string().max(20).optional(),
});

@Controller("test")
@Public("Platform tests run without a session")
class TestController {
  @Post("echo")
  @Mutation()
  @Endpoint({ summary: "Echo", body: echoBody })
  echo(@Body() body: z.infer<typeof echoBody>) {
    testState.executions++;
    return { ...body, executions: testState.executions };
  }

  @Post("flaky")
  @Mutation()
  @Endpoint({ summary: "Fails while failuresLeft > 0" })
  flaky() {
    testState.executions++;
    if (testState.failuresLeft > 0) {
      testState.failuresLeft--;
      throw new DomainError("PRODUCT_UNAVAILABLE");
    }
    return { ok: true, executions: testState.executions };
  }

  @Post("slow")
  @Mutation()
  @HttpCode(200)
  @Endpoint({ summary: "Waits for the gate" })
  async slow() {
    testState.executions++;
    await testState.gate;
    return { done: true };
  }

  @Post("insufficient")
  @Mutation()
  @Endpoint({ summary: "Ledger error" })
  insufficient() {
    throw new InsufficientFundsError();
  }

  @Post("locked")
  @Mutation()
  @Endpoint({ summary: "Domain error with params" })
  locked() {
    throw new DomainError("POCKET_LOCKED", undefined, { until: "2027-01-01T00:00:00.000Z" });
  }

  @Post("webhook")
  @SkipCsrf("Server-to-server callback in tests")
  @NoIdempotency("Test webhook")
  @Endpoint({ summary: "CSRF-exempt route" })
  webhook() {
    return { received: true };
  }

  @Get("boom")
  @Endpoint({ summary: "Unexpected error" })
  boom() {
    throw new Error("secret internal detail: password=hunter2");
  }

  @Get("items/:id")
  @Endpoint({ summary: "Param validation", params: z.object({ id: z.uuid() }) })
  item(@Param("id") id: string) {
    return { id };
  }

  @Get("search")
  @Endpoint({
    summary: "Query validation",
    query: z.object({ limit: z.coerce.number().int().min(1).max(50).default(10) }),
  })
  search(@Query() query: { limit: number }) {
    return { limit: query.limit };
  }
}

/** Not `@Public`: needs a session, like every real customer route. */
@Controller("test-private")
class PrivateTestController {
  @Post("who")
  @Mutation()
  @Endpoint({ summary: "Echoes the signed-in owner" })
  who(@CurrentUser() user: AuthContext) {
    testState.executions++;
    return { ownerId: user.ownerId, executions: testState.executions };
  }

  /** Stands in for a real sensitive action (a withdrawal) until those exist. */
  @Post("sensitive")
  @Mutation()
  @RequireStepUp("withdraw")
  @Endpoint({ summary: "Needs a fresh step-up for `withdraw`" })
  sensitive(@CurrentUser() user: AuthContext) {
    testState.executions++;
    return { ownerId: user.ownerId, executions: testState.executions };
  }
}

@Module({ controllers: [TestController, PrivateTestController] })
export class TestRoutesModule {}
