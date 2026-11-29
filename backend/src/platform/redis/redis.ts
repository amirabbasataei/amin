import {
  Inject,
  Injectable,
  Logger,
  type OnApplicationShutdown,
  type Provider,
} from "@nestjs/common";
import IORedis, { type Redis } from "ioredis";
import { PLATFORM_CONFIG, type PlatformConfig } from "../platform.config";

export const REDIS = Symbol("REDIS");

/**
 * One ioredis client for commands (rate-limit counters now; sessions and OTP state later).
 * `lazyConnect` means building the app (e.g. to generate the OpenAPI documents) never opens a socket;
 * the first command does. BullMQ makes its own connections (it needs `maxRetriesPerRequest: null`).
 */
export function createRedis(url: string): Redis {
  const client = new IORedis(url, {
    lazyConnect: true,
    maxRetriesPerRequest: 1,
    connectTimeout: 2000,
  });
  // Without a listener ioredis prints "Unhandled error event" for every failed reconnect.
  const log = new Logger("Redis");
  client.on("error", (err: Error) => log.warn(`connection error: ${err.message || err.name}`));
  return client;
}

@Injectable()
export class RedisShutdown implements OnApplicationShutdown {
  constructor(@Inject(REDIS) private readonly redis: Redis | null) {}
  async onApplicationShutdown() {
    if (!this.redis) return; // tests override REDIS with null
    if (this.redis.status === "ready") await this.redis.quit();
    else this.redis.disconnect();
  }
}

export const redisProviders: Provider[] = [
  {
    provide: REDIS,
    inject: [PLATFORM_CONFIG],
    useFactory: (config: PlatformConfig): Redis => createRedis(config.env.REDIS_URL),
  },
  RedisShutdown,
];
