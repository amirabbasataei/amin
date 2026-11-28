import { Module } from "@nestjs/common";
import { AuthModule } from "./auth/auth.module";
import { DatabaseModule } from "./database/database.module";
import { HealthModule } from "./health/health.module";
import { LedgerModule } from "./ledger/ledger.module";

@Module({
  imports: [DatabaseModule, HealthModule, LedgerModule, AuthModule],
})
export class AppModule {}
