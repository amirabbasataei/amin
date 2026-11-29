import "reflect-metadata";
import { NestFactory } from "@nestjs/core";
import { FastifyAdapter, type NestFastifyApplication } from "@nestjs/platform-fastify";
import helmet from "@fastify/helmet";
import cookie from "@fastify/cookie";
import rateLimit from "@fastify/rate-limit";
import { AppModule } from "./app.module";
import { loadEnv } from "./config/env";

async function bootstrap() {
  const env = loadEnv();
  const app = await NestFactory.create<NestFastifyApplication>(
    AppModule,
    new FastifyAdapter({ trustProxy: true }),
  );

  await app.register(helmet);
  await app.register(cookie, { secret: env.COOKIE_SECRET });
  // Coarse global limit; auth endpoints get their own stricter limits.
  await app.register(rateLimit, { max: 300, timeWindow: "1 minute" });

  // The client calls the API with a session cookie, so credentials must be allowed for one origin only.
  app.enableCors({ origin: env.CLIENT_ORIGIN, credentials: true });
  app.enableShutdownHooks();

  await app.listen(env.PORT, "0.0.0.0");
}

void bootstrap();
