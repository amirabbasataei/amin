import { Controller, HttpCode, Module, NotImplementedException, Post } from "@nestjs/common";

/**
 * Skeleton for the auth surface listed in FRONTEND_AUDIT_PLAN.md (A2-A8).
 * Every endpoint is a stub until OTP delivery, the session store and WebAuthn are built.
 */
@Controller("auth")
class AuthController {
  /** A4: validate the phone number, rate-limit, send an OTP. */
  @Post("otp/request")
  @HttpCode(202)
  requestOtp() {
    throw new NotImplementedException();
  }

  /** A2/A5: verify the OTP with attempt limits, then set the httpOnly session cookie. */
  @Post("otp/verify")
  verifyOtp() {
    throw new NotImplementedException();
  }

  /** A3: invalidate the session server-side. */
  @Post("logout")
  @HttpCode(204)
  logout() {
    throw new NotImplementedException();
  }
}

@Module({ controllers: [AuthController] })
export class AuthModule {}
