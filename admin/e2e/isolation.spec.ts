import { execFileSync } from "node:child_process";
import { test, expect } from "@playwright/test";
import { API_URL, COMPOSE, ROOT, createStaffWith, loginAs } from "./helpers";

test("e2e_stack_is_isolated", async ({ page }) => {
  expect(new URL(API_URL).port).toBe("18080");
  // A user created through the e2e API shows up in the admin, so the admin server talks to that same API.
  const email = await createStaffWith(["products.view"]);
  await loginAs(page, "owner@demo.local");
  await page.goto("/staff");
  await expect(page.getByRole("main").getByRole("row", { name: email })).toBeVisible();
});

test("client_ip_forwarded", async ({ browser }) => {
  const since = new Date(Date.now() - 2000).toISOString();
  const context = await browser.newContext({ extraHTTPHeaders: { "X-Forwarded-For": "203.0.113.9" } });
  await loginAs(await context.newPage(), "owner@demo.local");
  await context.close();

  // The e2e API logs the client IP it saw for each request at Debug (it also returns it as X-Seen-Client-IP).
  const logs = execFileSync("docker", [...COMPOSE, "logs", "api", "--no-log-prefix", "--since", since], { cwd: ROOT }).toString();
  expect(logs.match(/Client IP \S+ for POST \/auth\/login/g)).toContain("Client IP 203.0.113.9 for POST /auth/login");
});
