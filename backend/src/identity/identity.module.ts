import { Module, type DynamicModule } from "@nestjs/common";
import { APP_GUARD } from "@nestjs/core";
import type { Env } from "../config/env";
import { DomainModule } from "../domain/domain.module";
import { AuthController } from "./auth.controller";
import { IdentityService } from "./identity.service";
import { MeController } from "./me.controller";
import { OtpService } from "./otp.service";
import { MePasskeysController, PasskeyLoginController } from "./passkey.controller";
import { PasskeyService } from "./passkey.service";
import { SessionGuard } from "./session.guard";
import { StepUpController } from "./step-up.controller";
import { StepUpService } from "./step-up";
import { SessionService } from "./session.service";
import { FakeSmsSender, KavenegarSmsSender, SmsSender } from "./sms/sms-sender";

/**
 * Customer identity: one-time-code sign-in, sessions and `/me`. Imported by the public app only, so its
 * `SessionGuard` (deny by default) never applies to the admin listener, which gets its own in Phase 7.
 * The SMS adapter is picked by `SMS_PROVIDER`.
 */
@Module({})
export class IdentityModule {
  static forRoot(env: Env): DynamicModule {
    const sms = env.SMS_PROVIDER === "kavenegar" ? KavenegarSmsSender : FakeSmsSender;
    return {
      module: IdentityModule,
      imports: [DomainModule],
      controllers: [
        AuthController,
        MeController,
        PasskeyLoginController,
        MePasskeysController,
        StepUpController,
      ],
      providers: [
        sms,
        { provide: SmsSender, useExisting: sms },
        OtpService,
        SessionService,
        IdentityService,
        PasskeyService,
        StepUpService,
        { provide: APP_GUARD, useClass: SessionGuard },
      ],
      exports: [SessionService, SmsSender, StepUpService],
    };
  }
}
