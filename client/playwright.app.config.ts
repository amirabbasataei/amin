import { defineConfig, devices } from "@playwright/test";

/**
 * The built customer app in a real browser against a RUNNING public API (never part of `npm test`):
 * `e2e-app/`. Build first (`npm run build -w kif`, with `NEXT_PUBLIC_API_URL` pointing at that API); the
 * config starts `next start` on port 3100, the origin the API allows. Needs `LIVE_SMS_LOG`, the file the
 * API's one-time codes are written to. `scripts/ubuntu-verify.sh` section 10g runs it.
 */
export default defineConfig({
  testDir: "./e2e-app",
  timeout: 240_000,
  workers: 1,
  forbidOnly: Boolean(process.env.CI),
  reporter: "list",
  use: {
    baseURL: "http://localhost:3100",
    locale: "fa-IR",
    timezoneId: "Asia/Tehran",
    trace: "retain-on-failure",
  },
  webServer: {
    command: "npm run start",
    url: "http://localhost:3100/login",
    reuseExistingServer: false,
    timeout: 60_000,
  },
  // PW_USE_SYSTEM_CHROME=1 drives the installed Google Chrome instead of Playwright's own download.
  // Chromium only: the virtual authenticator is a Chrome DevTools feature.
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
