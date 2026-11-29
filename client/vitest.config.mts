import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  test: {
    environment: "jsdom",
    setupFiles: ["./vitest.setup.ts"],
    include: ["src/**/*.test.{ts,tsx}"],
    // lib/env.ts validates these at import time; tests must not depend on a local .env file.
    env: {
      NEXT_PUBLIC_API_URL: "http://localhost:4000",
      NEXT_PUBLIC_AMIAN_URL: "https://amian.example",
      NEXT_PUBLIC_KARIMAN_URL: "https://kariman.example",
    },
  },
});
