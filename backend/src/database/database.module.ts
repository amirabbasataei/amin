import { Global, Inject, Injectable, Module, type OnApplicationShutdown } from "@nestjs/common";
import { Pool } from "pg";
import { loadEnv } from "../config/env";

export const PG_POOL = Symbol("PG_POOL");

@Injectable()
class PoolShutdown implements OnApplicationShutdown {
  constructor(@Inject(PG_POOL) private readonly pool: Pool) {}
  async onApplicationShutdown() {
    await this.pool.end();
  }
}

@Global()
@Module({
  providers: [
    {
      provide: PG_POOL,
      useFactory: () => new Pool({ connectionString: loadEnv().DATABASE_URL, max: 10 }),
    },
    PoolShutdown,
  ],
  exports: [PG_POOL],
})
export class DatabaseModule {}
