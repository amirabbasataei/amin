// Writes the OpenAPI documents to packages/contracts (DEVELOPMENT_PLAN.md D10).
// Run from the repo root: `npm run contracts` (this, then the TypeScript type generation).
// It builds the apps without listening and without touching Postgres or Redis, so it needs no
// secrets; the placeholders below only satisfy env validation.
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

process.env.DATABASE_URL ??= "postgres://contracts:contracts@localhost:5432/contracts";
process.env.REDIS_URL ??= "redis://localhost:6379";
process.env.CLIENT_ORIGIN ??= "http://localhost:3100";
process.env.COOKIE_SECRET ??= "contracts-generation-only-not-a-secret";
process.env.ENCRYPTION_KEY ??= "0123456789abcdef".repeat(4); // generation only, not a secret
process.env.LOG_LEVEL = "silent";
process.env.NODE_ENV = "development";

async function main() {
  // Imported after the env is set: some modules read it when they are first evaluated.
  const { API_VERSION, createApp, OPENAPI_INFO } = await import("../src/bootstrap");
  const { buildOpenApi } = await import("../src/platform/openapi/openapi");

  const outDir = join(__dirname, "..", "..", "packages", "contracts");
  mkdirSync(outDir, { recursive: true });

  for (const audience of ["public", "admin"] as const) {
    const app = await createApp(audience);
    try {
      const doc = buildOpenApi(app, { ...OPENAPI_INFO[audience], version: API_VERSION });
      const file = join(outDir, `openapi.${audience}.json`);
      writeFileSync(file, `${JSON.stringify(doc, null, 2)}\n`);
      console.log(`wrote ${file}`);
    } finally {
      await app.close();
    }
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
