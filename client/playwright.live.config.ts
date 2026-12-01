import { defineConfig, devices } from "@playwright/test";

/**
 * Browser checks against a RUNNING API (never part of `npm test`): `e2e-live/`. Chromium only, because the
 * virtual authenticator is a Chrome DevTools feature. Needs `LIVE_API_URL` (default http://localhost:4000)
 * and `LIVE_SMS_LOG`, the file the API's one-time codes are written to (the server log in development, or
 * the file `npm run live-server -w amin-backend` writes). `scripts/ubuntu-verify.sh` section 10d runs it.
 */
export default defineConfig({
  testDir: "./e2e-live",
  timeout: 180_000,
  fullyParallel: false,
  workers: 1,
  forbidOnly: Boolean(process.env.CI),
  reporter: "list",
  use: { trace: "retain-on-failure" },
  // PW_USE_SYSTEM_CHROME=1 drives the installed Google Chrome instead of Playwright's own download.
  projects: [
    {
      name: "chromium",
      use: {
        ...devices["Desktop Chrome"],
        ...(process.env.PW_USE_SYSTEM_CHROME ? { channel: "chrome" } : {}),
      },
    },
  ],
});
