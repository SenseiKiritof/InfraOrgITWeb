import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "./e2e",
  timeout: 30_000,
  // One worker: the suite signs in as the same admin user, and concurrent
  // tests create more sessions than SessionStore:MaxSessionsPerUser keeps, so
  // the store evicts the oldest live session. Parallel workers also race the
  // two write specs on the shared haproxy-test fixture configuration version.
  workers: 1,
  use: {
    baseURL: process.env.E2E_BASE_URL ?? "http://localhost:3000",
    trace: "retain-on-failure",
    ignoreHTTPSErrors: process.env.E2E_IGNORE_HTTPS === "1",
  },
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"] },
    },
  ],
});
