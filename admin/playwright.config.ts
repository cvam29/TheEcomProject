import { defineConfig } from "@playwright/test";

// Tests run against their own stack, never the dev one (:8080 / :3001):
// - API: docker compose project "ecom-e2e" on :18080 (started by globalSetup, removed by globalTeardown unless E2E_KEEP=1);
// - admin: a production build in .next-e2e served on :3101 (no clash with `next dev`, which owns .next).
// Set here, not in the shell, so a dev API_URL/API_KEY can never leak in.
process.env.API_URL = "http://localhost:18080";
process.env.API_KEY = "e2e-key";

export default defineConfig({
  testDir: "./e2e",
  globalSetup: "./e2e/global-setup.ts",
  globalTeardown: "./e2e/global-teardown.ts",
  use: { baseURL: "http://localhost:3101" },
  webServer: {
    command: "pnpm exec next build && pnpm exec next start -p 3101",
    url: "http://localhost:3101/login",
    env: { NEXT_DIST_DIR: ".next-e2e", API_URL: process.env.API_URL, API_KEY: process.env.API_KEY },
    reuseExistingServer: false,
    timeout: 300_000,
  },
});
