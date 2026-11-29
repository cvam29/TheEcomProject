import { defineConfig } from "@playwright/test";

// Tests run against their own stack, never the dev one (:8080 / :3000) nor the admin's ecom-e2e:
// - API: docker compose project "ecom-sf-e2e" on :28080 (started by globalSetup, removed by globalTeardown unless E2E_KEEP=1);
// - storefront: a production build in .next-e2e served on :3100 (no clash with `next dev`, which owns .next).
// Set here, not in the shell, so a dev API_URL/API_KEY can never leak in.
process.env.API_URL = "http://localhost:28080";
process.env.API_KEY = "e2e-key";

export default defineConfig({
  testDir: "./e2e",
  globalSetup: "./e2e/global-setup.ts",
  globalTeardown: "./e2e/global-teardown.ts",
  // One worker, phone first: shopper_ip_is_forwarded must make the build's first catalog calls (the 60s catalog cache
  // would otherwise answer them), and home_without_collections_shows_newest_products (desktop, last) changes shared data.
  workers: 1,
  fullyParallel: false,
  use: { baseURL: "http://localhost:3100" },
  projects: [
    { name: "phone", use: { viewport: { width: 390, height: 844 } } },
    { name: "desktop", use: { viewport: { width: 1440, height: 900 } } },
  ],
  webServer: {
    // A fresh .next-e2e each run: next start keeps the catalog cache on disk, and a stale one would answer the first calls.
    command: `node -e "require('fs').rmSync('.next-e2e',{recursive:true,force:true})" && pnpm exec next build && pnpm exec next start -p 3100`,
    // A static file, so the readiness probe makes no API calls (see workers above).
    url: "http://localhost:3100/favicon.ico",
    env: { NEXT_DIST_DIR: ".next-e2e", API_URL: process.env.API_URL, API_KEY: process.env.API_KEY },
    reuseExistingServer: false,
    timeout: 300_000,
  },
});
