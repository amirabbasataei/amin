import { Test } from "@nestjs/testing";
import type { NestFastifyApplication } from "@nestjs/platform-fastify";
import type { LightMyRequestResponse } from "fastify";
import { AdminModule } from "../src/admin/admin.module";
import { configureApp, createAdapter } from "../src/bootstrap";
import { loadEnv, type Env } from "../src/config/env";
import { PG_POOL } from "../src/database/database.module";
import { FakeSmsSender, SmsSender } from "../src/identity/sms/sms-sender";
import { PublicModule } from "../src/public/public.module";
import { Clock, FakeClock } from "../src/platform/clock/clock";
import { KV_STORE, type KvStore } from "../src/platform/kv/kv";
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
    ENCRYPTION_KEY: "0123456789abcdef".repeat(4),
    LOG_LEVEL: "silent",
    ...overrides,
  });
}

export interface TestApp {
  app: NestFastifyApplication;
  clock: FakeClock;
  queue: InMemoryQueue;
  /** The SMS "provider": what a customer would have received. */
  sms: FakeSmsSender;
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
  /** Keep the system clock instead of the fake one (`clock` then does not drive the app). */
  realClock?: boolean;
  /** Share one fake clock between two apps (for example the public and the admin listener). */
  clock?: FakeClock;
  /** Share one key-value store between two apps, as production shares Redis (sessions seen from both). */
  kv?: KvStore;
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
  const clock = options.clock ?? new FakeClock("2026-06-01T08:00:00.000Z");
  const queue = new InMemoryQueue();
  const db: PoolLike = options.db ?? new NoDb();
  const sms = new FakeSmsSender(platformConfig(audience, env));

  const root = audience === "admin" ? AdminModule.forRoot(env) : PublicModule.forRoot(env);
  let builder = Test.createTestingModule({
    imports: [root, ...(options.withTestRoutes && audience === "public" ? [TestRoutesModule] : [])],
  })
    .overrideProvider(PG_POOL)
    .useValue(db)
    .overrideProvider(REDIS)
    .useValue(options.redisUrl ? createRedis(options.redisUrl) : null)
    .overrideProvider(BullJobQueue)
    .useValue(queue)
    .overrideProvider(SmsSender)
    .useValue(sms);
  if (options.kv) builder = builder.overrideProvider(KV_STORE).useValue(options.kv);
  // The browser-driven check (`test/live-server.ts`) needs time to pass by itself.
  const moduleRef = await (
    options.realClock ? builder : builder.overrideProvider(Clock).useValue(clock)
  ).compile();

  const app = moduleRef.createNestApplication<NestFastifyApplication>(createAdapter(env));
  await configureApp(app, platformConfig(audience, env));
  await app.init();
  await app.getHttpAdapter().getInstance().ready();

  return {
    app,
    clock,
    queue,
    sms,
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

export interface SignedIn {
  /** Headers a browser sends on a state-changing request after signing in. */
  headers: Record<string, string>;
  /** The session cookie value. */
  sid: string;
  cookieName: string;
  csrfToken: string;
  /** The token the browser held before signing in (bound to no session). */
  anonCsrfToken: string;
  user: { id: string; phone: string; fullName: string | null; kycLevel: number };
}

/** Requests a code, reads it from the fake SMS and verifies it. Uses a fresh anonymous browser. */
export async function signIn(t: TestApp, phone = "09121234567"): Promise<SignedIn> {
  const anon = await csrfHeaders(t);
  const requested = await t.inject({
    method: "POST",
    url: "/auth/otp/request",
    headers: { ...anon, "idempotency-key": newKey() },
    payload: { phone },
  });
  if (requested.statusCode !== 202) throw new Error(`otp/request: ${requested.body}`);
  const e164 = `+98${phone.replace(/^0/, "")}`;
  const code = t.sms.lastCode(e164);
  if (!code) throw new Error("the fake SMS captured no code");

  const verified = await t.inject({
    method: "POST",
    url: "/auth/otp/verify",
    headers: anon,
    payload: { phone, code },
  });
  if (verified.statusCode !== 200) throw new Error(`otp/verify: ${verified.body}`);
  const body = verified.json<{ csrfToken: string; user: SignedIn["user"] }>();
  const sessionCookie = verified.cookies.find((c) => /_sid$/.test(c.name));
  if (!sessionCookie) throw new Error("no session cookie was set");
  const csrfCookie = (anon.cookie ?? "").split("=");
  return {
    headers: {
      origin: ALLOWED_ORIGIN,
      cookie: `${csrfCookie[0]}=${csrfCookie[1]}; ${sessionCookie.name}=${sessionCookie.value}`,
      "x-csrf-token": body.csrfToken,
    },
    sid: sessionCookie.value,
    cookieName: sessionCookie.name,
    csrfToken: body.csrfToken,
    anonCsrfToken: anon["x-csrf-token"] as string,
    user: body.user,
  };
}

/** The cookie header for a GET as this signed-in browser. */
export function cookieOf(s: SignedIn): { cookie: string } {
  return { cookie: s.headers.cookie ?? "" };
}

export { TransactionalDb, testDatabaseUrl };
export type { LightMyRequestResponse };
