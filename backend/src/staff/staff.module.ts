import { Module } from "@nestjs/common";
import { APP_GUARD, APP_INTERCEPTOR } from "@nestjs/core";
import { DomainModule } from "../domain/domain.module";
import { CryptoService } from "../platform/crypto/crypto.service";
import { AdminAuditInterceptor } from "./admin-audit.interceptor";
import { PasswordService } from "./password.service";
import { StaffAuthController } from "./staff-auth.controller";
import { StaffAuthService } from "./staff-auth.service";
import { StaffSessionGuard } from "./staff-session.guard";
import { StaffSessionService } from "./staff-session.service";
import { StaffController, StaffMeController } from "./staff.controller";
import { StaffService } from "./staff.service";
import { TotpService } from "./totp.service";

/**
 * Staff identity for the admin app only: password + TOTP sign-in, sessions, roles and permissions, staff
 * administration and the admin audit interceptor. Its `StaffSessionGuard` is deny-by-default, so it must
 * never be imported by the public app (customers have their own `SessionGuard`).
 */
@Module({
  imports: [DomainModule],
  controllers: [StaffAuthController, StaffMeController, StaffController],
  providers: [
    CryptoService,
    PasswordService,
    TotpService,
    StaffSessionService,
    StaffAuthService,
    StaffService,
    { provide: APP_GUARD, useClass: StaffSessionGuard },
    { provide: APP_INTERCEPTOR, useClass: AdminAuditInterceptor },
  ],
  exports: [StaffSessionService],
})
export class StaffModule {}
