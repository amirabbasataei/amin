import { Controller, Get, Inject, Module } from "@nestjs/common";
import { Pool } from "pg";
import { z } from "zod";
import { PG_POOL } from "../database/database.module";
import { Endpoint, Public } from "../platform/http/decorators";

export const healthResponse = z.object({ status: z.literal("ok") });

@Controller("health")
@Public("Uptime probes carry no session")
class HealthController {
  constructor(@Inject(PG_POOL) private readonly pool: Pool) {}

  @Get()
  @Endpoint({
    summary: "Liveness and database check",
    tags: ["platform"],
    response: { schema: healthResponse },
  })
  async check() {
    await this.pool.query("SELECT 1");
    return { status: "ok" };
  }
}

@Module({ controllers: [HealthController] })
export class HealthModule {}
