import { test, expect } from "@playwright/test";
import { loginAs } from "./helpers";

test("admin_home_shows_store_name", async ({ page }) => {
  await loginAs(page, "owner@demo.local"); // "/" is behind login since M1
  await expect(page.getByRole("main").getByText("Demo Store")).toBeVisible();
});
