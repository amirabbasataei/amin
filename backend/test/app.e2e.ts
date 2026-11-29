import { Test } from "@nestjs/testing";
import type { NestFastifyApplication } from "@nestjs/platform-fastify";
import type { LightMyRequestResponse } from "fastify";
import { AdminModule } from "../src/admin/admin.module";
import { configureApp, createAdapter } from "../src/bootstrap";
import { loadEnv, type Env } from "../src/config/env";
import { PG_POOL } from "../src/database/database.module";
import { PublicModule } from "../src/public/public.module";
import { Clock, FakeClock } from "../src/platform/clock/clock";
import { platformConfig, type Audience } from "../src/platform/platform.config";
import { BullJobQueue } from "../src/platform/queue/bull-queue";
import { InMemoryQueue } from "../src/platform/queue/queue";
import { createRedis, REDIS } from "../src/platform/redis/redis";
import { NoDb, TransactionalDb, testDatabaseUrl, type PoolLike } from "./db";
import { TestRoutesModule } from "./test-routes";

export const ALLOWED_ORIGIN = "http://localhost:3100";
export const ADMIN_ORIGIN = "http://localhost:3200";

export function testEnv(overrides: Record<string, string> = {}): Env {
  return loadEnv({
    NODE_ENV: "test",
    DATABASE_URL: testDatabaseUrl() ?? "postgres://unused:unused@localhost:5432/unused_test",
    REDIS_URL: "redis://localhost:6379",
    CLIENT_ORIGIN: ALLOWED_ORIGIN,
    ADMIN_ORIGIN,
    COOKIE_SECRET: "e2e-only-cookie-secret-e2e-only-cookie-secret",
    LOG_LEVEL: "silent",
    ...overrides,
  });
}

export interface TestApp {
  app: NestFastifyApplication;
  clock: FakeClock;
  queue: InMemoryQueue;
  close(): Promise<void>;
  /** Fastify's own `inject`, i.e. the real HTTP pipeline without a socket. */
  inject: NestFastifyApplication["inject"];
}

export interface TestAppOptions {
  /** Defaults to a transaction-scoped database when DATABASE_URL_TEST is set, otherwise none. */
  db?: PoolLike;
  /** Adds the test-only routes (`/test/...`) to the public app. */
  withTestRoutes?: boolean;
  env?: Record<string, string>;
  /** Use a real Redis for rate limiting instead of the in-memory store (needs REDIS_URL_TEST). */
  redisUrl?: string;
}

/**
 * Boots one listener (public or admin) exactly as `main.ts` does (same Fastify adapter and plugins)
 * with the fake clock, the in-memory queue, no Redis (in-memory rate limit) and the given database.
 */
export async function createTestApp(
  audience: Audience,
  options: TestAppOptions = {},
): Promise<TestApp> {
  const env = testEnv(options.env);
  const clock = new FakeClock("2026-06-01T08:00:00.000Z");
  const queue = new InMemoryQueue();
  const db: PoolLike = options.db ?? new NoDb();

  const root = audience === "admin" ? AdminModule.forRoot(env) : PublicModule.forRoot(env);
  const moduleRef = await Test.createTestingModule({
    imports: [root, ...(options.withTestRoutes && audience === "public" ? [TestRoutesModule] : [])],
  })
    .overrideProvider(PG_POOL)
    .useValue(db)
    .overrideProvider(REDIS)
    .useValue(options.redisUrl ? createRedis(options.redisUrl) : null)
    .overrideProvider(Clock)
    .useValue(clock)
    .overrideProvider(BullJobQueue)
    .useValue(queue)
    .compile();

  const app = moduleRef.createNestApplication<NestFastifyApplication>(createAdapter(env));
  await configureApp(app, platformConfig(audience, env));
  await app.init();
  await app.getHttpAdapter().getInstance().ready();

  return {
    app,
    clock,
    queue,
    inject: app.inject.bind(app) as NestFastifyApplication["inject"],
    close: () => app.close(),
  };
}

/** Fetches a CSRF token and returns the headers a browser would send on the next mutation. */
export async function csrfHeaders(
  t: TestApp,
  audience: Audience = "public",
): Promise<Record<string, string>> {
  const res = await t.inject({
    method: "GET",
    url: audience === "admin" ? "/admin/csrf" : "/csrf",
  });
  const { csrfToken } = res.json<{ csrfToken: string }>();
  const cookie = res.cookies[0];
  if (!cookie) throw new Error("No CSRF cookie was set");
  return {
    origin: audience === "admin" ? ADMIN_ORIGIN : ALLOWED_ORIGIN,
    cookie: `${cookie.name}=${cookie.value}`,
    "x-csrf-token": csrfToken,
  };
}

export function newKey(): string {
  return crypto.randomUUID();
}

export { TransactionalDb, testDatabaseUrl };
export type { LightMyRequestResponse };
