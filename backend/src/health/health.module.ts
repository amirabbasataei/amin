import { Controller, Get, Inject, Module } from "@nestjs/common";
import { Pool } from "pg";
import { PG_POOL } from "../database/database.module";

@Controller("health")
class HealthController {
  constructor(@Inject(PG_POOL) private readonly pool: Pool) {}

  @Get()
  async check() {
    await this.pool.query("SELECT 1");
    return { status: "ok" };
  }
}

@Module({ controllers: [HealthController] })
export class HealthModule {}
