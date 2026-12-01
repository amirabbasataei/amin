import { defineConfig, devices } from "@playwright/test";

/**
 * The same browser, but against the REAL admin API: used only by scripts/ubuntu-verify.sh (section 10c), which
 * boots the API with Postgres and Redis, creates a throwaway super admin and starts `next start` on port 3200.
 * No fixtures: cookies, CSRF, CORS, TOTP and RBAC are the real ones.
 */
export default defineConfig({
  testDir: "./e2e-live",
  timeout: 240_000,
  workers: 1,
  reporter: "list",
  use: {
    baseURL: process.env.LIVE_ADMIN_URL ?? "http://localhost:3200",
    locale: "fa-IR",
    timezoneId: "Asia/Tehran",
    trace: "retain-on-failure",
  },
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
