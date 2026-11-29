import "reflect-metadata";
import { createApp } from "./bootstrap";
import { loadEnv } from "./config/env";

/**
 * Two Fastify apps from one process and one codebase (DEVELOPMENT_PLAN.md D2): the public app on
 * `PORT` and the admin app on `ADMIN_HOST:ADMIN_PORT`, each with its own module graph and OpenAPI
 * document. The admin listener must stay on an internal interface or VPN.
 */
async function bootstrap() {
  const env = loadEnv();
  const pub = await createApp("public", env);
  const admin = await createApp("admin", env);

  await pub.listen(env.PORT, "0.0.0.0");
  await admin.listen(env.ADMIN_PORT, env.ADMIN_HOST);
}

void bootstrap();
