import "reflect-metadata";
import { type DynamicModule } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { FastifyAdapter, type NestFastifyApplication } from "@nestjs/platform-fastify";
import cookie from "@fastify/cookie";
import helmet from "@fastify/helmet";
import rateLimit from "@fastify/rate-limit";
import type { Redis } from "ioredis";
import { AdminModule } from "./admin/admin.module";
import { ipAllowlistHook } from "./admin/ip-allowlist";
import { loadEnv, type Env } from "./config/env";
import { FakePaymentGateway } from "./integrations/psp/fake";
import { registerFakePspPage } from "./integrations/psp/fake-page";
import { DomainError } from "./platform/errors/domain-error";
import { buildLoggerOptions } from "./platform/http/logging";
import { generateRequestId } from "./platform/http/request-id";
import { buildOpenApi } from "./platform/openapi/openapi";
import { platformConfig, type Audience, type PlatformConfig } from "./platform/platform.config";
import { REDIS } from "./platform/redis/redis";
import { PublicModule } from "./public/public.module";

export const API_VERSION = "0.1.0";

export const OPENAPI_INFO: Record<
  Audience,
  { title: string; description: string; path: string; sessionCookie?: string }
> = {
  public: {
    title: "Amin (Kif) public API",
    description: "Customer-facing API. Errors are RFC 9457 problem+json.",
    path: "/openapi.json",
    // The production name; development drops the `__Host-` prefix (it needs Secure).
    sessionCookie: "__Host-kif_sid",
  },
  admin: {
    title: "Amin admin API",
    description: "Staff API, served only on the internal admin listener.",
    path: "/admin/openapi.json",
    sessionCookie: "__Host-amin_admin_sid",
  },
};

export function rootModule(audience: Audience, env: Env): DynamicModule {
  return audience === "admin" ? AdminModule.forRoot(env) : PublicModule.forRoot(env);
}

export function createAdapter(env: Env): FastifyAdapter {
  return new FastifyAdapter({
    trustProxy: true,
    genReqId: generateRequestId,
    logger: env.LOG_LEVEL === "silent" ? false : buildLoggerOptions(env.LOG_LEVEL),
    bodyLimit: 1024 * 1024,
  });
}

/**
 * Registers the Fastify plugins and hooks both listeners share. Used by `main.ts` and by the e2e
 * harness, so tests exercise the same wiring as production.
 */
export async function configureApp(
  app: NestFastifyApplication,
  config: PlatformConfig,
): Promise<void> {
  const { env, audience } = config;
  const redis = app.get<Redis | null>(REDIS, { strict: false });

  // First hook on the admin listener: a client outside ADMIN_ALLOWED_CIDRS never reaches rate limiting, CSRF,
  // sessions or routing.
  if (audience === "admin" && env.ADMIN_ALLOWED_CIDRS.entries.length > 0) {
    app
      .getHttpAdapter()
      .getInstance()
      .addHook("onRequest", ipAllowlistHook(env.ADMIN_ALLOWED_CIDRS));
  }
  await app.register(helmet);
  await app.register(cookie, { secret: env.COOKIE_SECRET });
  // Coarse global limit; auth endpoints get their own stricter limits. Counters live in Redis so
  // they are shared across processes; without a client (tests) they stay in memory.
  await app.register(rateLimit, {
    max: 300,
    timeWindow: "1 minute",
    nameSpace: `rl:${audience}:`,
    ...(redis ? { redis } : {}),
    errorResponseBuilder: (_req, context) =>
      new DomainError("RATE_LIMITED", undefined, {
        retryAfterSeconds: Math.max(1, Math.ceil(context.ttl / 1000)),
      }),
  });

  const fastify = app.getHttpAdapter().getInstance();
  fastify.addHook("onRequest", (request, reply, done) => {
    void reply.header("x-request-id", request.id);
    done();
  });

  // The front-end calls the API with cookies, so credentials are allowed for exactly one origin.
  app.enableCors({
    origin: config.allowedOrigin,
    credentials: true,
    // The default is GET, HEAD and POST only, which would make every browser DELETE or PUT fail its preflight
    // (`DELETE /me/sessions/{id}`, `DELETE /me/passkeys/{id}`, `PUT /admin/staff/{id}/role`).
    methods: ["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE"],
    exposedHeaders: ["x-request-id", "idempotent-replayed", "retry-after"],
  });
  app.enableShutdownHooks();

  // The fake gateway's payment page (`loadEnv` refuses the fake in production).
  if (audience === "public" && env.PSP_PROVIDER === "fake" && env.NODE_ENV !== "production") {
    registerFakePspPage(fastify, app.get(FakePaymentGateway, { strict: false }));
  }

  // The contract is served for developers; production consumes the committed file instead.
  if (env.NODE_ENV !== "production") {
    const info = OPENAPI_INFO[audience];
    fastify.get(info.path, () => buildOpenApi(app, { ...info, version: API_VERSION }));
  }
}

export async function createApp(
  audience: Audience,
  env: Env = loadEnv(),
): Promise<NestFastifyApplication> {
  const app = await NestFactory.create<NestFastifyApplication>(
    rootModule(audience, env),
    createAdapter(env),
  );
  await configureApp(app, platformConfig(audience, env));
  return app;
}
