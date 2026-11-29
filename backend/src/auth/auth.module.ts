import { Controller, HttpCode, Module, NotImplementedException, Post } from "@nestjs/common";
import { Endpoint, Mutation, NoIdempotency } from "../platform/http/decorators";

/**
 * Skeleton for the auth surface listed in FRONTEND_AUDIT_PLAN.md (A2-A8).
 * Every endpoint is a stub (501) until OTP delivery and the session store are built (Phase 6).
 */
@Controller("auth")
class AuthController {
  /** A4: validate the phone number, rate-limit, send an OTP. */
  @Post("otp/request")
  @HttpCode(202)
  @Mutation()
  @Endpoint({ summary: "Request a one-time code (not implemented yet)", tags: ["auth"] })
  requestOtp() {
    throw new NotImplementedException();
  }

  /** A2/A5: verify the OTP with attempt limits, then set the httpOnly session cookie. */
  @Post("otp/verify")
  @HttpCode(200)
  @Mutation()
  @Endpoint({ summary: "Verify a one-time code (not implemented yet)", tags: ["auth"] })
  verifyOtp() {
    throw new NotImplementedException();
  }

  /** A3: invalidate the session server-side. */
  @Post("logout")
  @HttpCode(204)
  @NoIdempotency("Logging out twice has the same effect as once")
  @Endpoint({
    summary: "End the session (not implemented yet)",
    tags: ["auth"],
    response: { status: 204, description: "Session ended" },
  })
  logout() {
    throw new NotImplementedException();
  }
}

@Module({ controllers: [AuthController] })
export class AuthModule {}
