import { defineConfig, devices } from "@playwright/test";

/**
 * Browser smoke tests against a production build (`npm run build` first). The API is faked per test with
 * `page.route` fixtures in e2e/ (never in shipped code); the live API is covered by scripts/ubuntu-verify.sh.
 * Run: `npm run test:e2e -w amin-admin` (needs `npx playwright install chromium firefox` once).
 */
export default defineConfig({
  testDir: "./e2e",
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: "http://localhost:3200",
    locale: "fa-IR",
    timezoneId: "Asia/Tehran",
    trace: "retain-on-failure",
  },
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"], viewport: { width: 1280, height: 800 } },
    },
    {
      name: "firefox",
      use: { ...devices["Desktop Firefox"], viewport: { width: 1280, height: 800 } },
    },
  ],
  webServer: {
    command: "npm run start",
    url: "http://localhost:3200/login",
    reuseExistingServer: !process.env.CI,
    timeout: 60_000,
    // NEXT_PUBLIC_* are inlined by `npm run build`, so the API origin (http://localhost:4001, which the fixtures
    // answer) must be what the build was made with: see .env.example.
  },
});
