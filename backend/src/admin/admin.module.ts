import { Controller, Get, Inject, Module, type DynamicModule } from "@nestjs/common";
import { Pool } from "pg";
import type { Env } from "../config/env";
import { DatabaseModule, PG_POOL } from "../database/database.module";
import { DomainModule } from "../domain/domain.module";
import { AdminCsrfController } from "../platform/csrf/csrf.controllers";
import { Endpoint, Public } from "../platform/http/decorators";
import { platformConfig } from "../platform/platform.config";
import { PlatformModule } from "../platform/platform.module";
import { healthResponse } from "../health/health.module";
import { StaffModule } from "../staff/staff.module";
import { SupportModule } from "../support/support.module";

@Controller("admin/health")
@Public("Uptime probes carry no session")
class AdminHealthController {
  constructor(@Inject(PG_POOL) private readonly pool: Pool) {}

  @Get()
  @Endpoint({
    summary: "Liveness and database check (admin listener)",
    tags: ["platform"],
    response: { schema: healthResponse },
  })
  async check() {
    await this.pool.query("SELECT 1");
    return { status: "ok" };
  }
}

/**
 * Root of the staff app (port `ADMIN_PORT`, internal network or VPN only; DEVELOPMENT_PLAN.md D2).
 * Admin controllers are registered here and nowhere else, so they cannot be reached on the public port.
 * Staff identity (`StaffModule`: sessions, RBAC, admin audit) is deny by default: every route needs a staff session unless it says `@Public(reason)`.
 */
@Module({})
export class AdminModule {
  static forRoot(env: Env): DynamicModule {
    return {
      module: AdminModule,
      imports: [
        PlatformModule.forRoot(platformConfig("admin", env)),
        DatabaseModule,
        DomainModule,
        StaffModule,
        SupportModule,
      ],
      controllers: [AdminHealthController, AdminCsrfController],
    };
  }
}
