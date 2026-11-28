import { test, expect } from "@playwright/test";

test("admin_home_shows_store_name", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByText("Demo Store")).toBeVisible();
});
