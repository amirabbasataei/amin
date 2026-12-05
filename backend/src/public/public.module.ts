import { type DynamicModule, Module } from "@nestjs/common";
import type { Env } from "../config/env";
import { DatabaseModule } from "../database/database.module";
import { HealthModule } from "../health/health.module";
import { DomainModule } from "../domain/domain.module";
import { IdentityModule } from "../identity/identity.module";
import { KycModule } from "../kyc/kyc.module";
import { TopupModule } from "../operations/topup/topup.module";
import { OutboxRelay } from "../outbox/outbox.relay";
import { PublicCsrfController } from "../platform/csrf/csrf.controllers";
import { platformConfig } from "../platform/platform.config";
import { PlatformModule } from "../platform/platform.module";
import { WalletModule } from "../wallet/wallet.module";

/** Root of the customer-facing app (port `PORT`). Customer modules are added here as phases land. */
@Module({})
export class PublicModule {
  static forRoot(env: Env): DynamicModule {
    return {
      module: PublicModule,
      imports: [
        PlatformModule.forRoot(platformConfig("public", env)),
        DatabaseModule,
        HealthModule,
        DomainModule,
        IdentityModule.forRoot(env),
        KycModule.forRoot(env),
        WalletModule,
        TopupModule.forRoot(env),
      ],
      controllers: [PublicCsrfController],
      providers: [OutboxRelay],
    };
  }
}
