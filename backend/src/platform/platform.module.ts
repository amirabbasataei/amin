import { type DynamicModule, Module } from "@nestjs/common";
import { APP_FILTER, APP_GUARD, APP_INTERCEPTOR } from "@nestjs/core";
import { Clock, SystemClock } from "./clock/clock";
import { CsrfGuard } from "./csrf/csrf.guard";
import { CsrfService } from "./csrf/csrf.service";
import { ProblemFilter } from "./errors/problem.filter";
import { ValidationInterceptor } from "./http/validation.interceptor";
import { IdempotencyInterceptor } from "./idempotency/idempotency.interceptor";
import { IdempotencyService } from "./idempotency/idempotency.service";
import type { Redis } from "ioredis";
import { KV_STORE, MemoryKv, type KvStore } from "./kv/kv";
import { RedisKv } from "./kv/redis-kv";
import { PLATFORM_CONFIG, type PlatformConfig } from "./platform.config";
import { BullJobQueue } from "./queue/bull-queue";
import { JobQueue } from "./queue/queue";
import { redisProviders, REDIS } from "./redis/redis";

/**
 * Cross-cutting services for one listener: problem+json errors, validation, idempotency, CSRF, clock,
 * Redis and the job queue. Each app (public, admin) imports its own instance configured for its audience.
 * Interceptors run in listed order: validate first so an invalid request never consumes an idempotency key.
 */
@Module({})
export class PlatformModule {
  static forRoot(config: PlatformConfig): DynamicModule {
    return {
      module: PlatformModule,
      global: true,
      providers: [
        { provide: PLATFORM_CONFIG, useValue: config },
        { provide: Clock, useClass: SystemClock },
        ...redisProviders,
        BullJobQueue,
        { provide: JobQueue, useExisting: BullJobQueue },
        {
          // Redis in production; in-process when the REDIS provider is null (tests, no Redis).
          provide: KV_STORE,
          inject: [REDIS, Clock],
          useFactory: (redis: Redis | null, clock: Clock): KvStore =>
            redis ? new RedisKv(redis) : new MemoryKv(clock),
        },
        CsrfService,
        IdempotencyService,
        { provide: APP_FILTER, useClass: ProblemFilter },
        { provide: APP_GUARD, useClass: CsrfGuard },
        { provide: APP_INTERCEPTOR, useClass: ValidationInterceptor },
        { provide: APP_INTERCEPTOR, useClass: IdempotencyInterceptor },
      ],
      exports: [
        PLATFORM_CONFIG,
        Clock,
        JobQueue,
        BullJobQueue,
        REDIS,
        KV_STORE,
        CsrfService,
        IdempotencyService,
      ],
    };
  }
}
