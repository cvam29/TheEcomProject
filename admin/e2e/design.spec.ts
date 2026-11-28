import { test, expect } from "@playwright/test";
import { loginAs, uniq } from "./helpers";

test("primary_button_uses_brand_accent", async ({ page }) => {
  await page.goto("/login");
  const button = page.getByRole("main").getByRole("button", { name: "Log in" });
  // Resolve --brand-accent to rgb() the same way the browser resolves the button's background.
  const accent = await page.evaluate(() => {
    const probe = document.createElement("div");
    probe.style.backgroundColor = "var(--brand-accent)";
    document.body.append(probe);
    const color = getComputedStyle(probe).backgroundColor;
    probe.remove();
    return color;
  });
  expect(accent).not.toBe("rgba(0, 0, 0, 0)"); // the token exists
  await expect(button).toHaveCSS("background-color", accent);
});

test("active_nav_item_is_marked", async ({ page }) => {
  await loginAs(page, "owner@demo.local");
  await page.goto("/staff");
  const nav = page.getByRole("navigation");
  await expect(nav.getByRole("link", { name: "Staff" })).toHaveAttribute("aria-current", "page");
  await expect(nav.getByRole("link", { name: "Roles" })).not.toHaveAttribute("aria-current");
});

test("manage_ticks_view_in_role_editor", async ({ page }) => {
  await loginAs(page, "owner@demo.local");
  await page.goto("/roles/new");
  const main = page.getByRole("main");
  const view = main.getByLabel("Products: view");
  await expect(view).not.toBeChecked();
  await main.getByLabel("Products: manage").check();
  await expect(view).toBeChecked();
  await expect(view).toBeDisabled(); // can't untick View while Manage is ticked
  await main.getByLabel("Products: manage").uncheck();
  await expect(view).toBeChecked(); // stays ticked, but can be unticked again
  await expect(view).toBeEnabled();
  await view.uncheck();
  await expect(view).not.toBeChecked();
});

test.describe("mobile", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test("mobile_menu_reveals_nav", async ({ page }) => {
    await loginAs(page, "owner@demo.local");
    await page.goto("/staff");
    const nav = page.getByRole("navigation");
    await expect(nav.getByRole("link", { name: "Roles" })).toBeHidden();
    await page.locator("summary", { hasText: "Menu" }).click();
    await expect(nav.getByRole("link", { name: "Roles" })).toBeVisible();
    await expect(nav.getByRole("link", { name: "Staff" })).toBeVisible();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);
  });
});

test("save_shows_confirmation", async ({ page }) => {
  await loginAs(page, "owner@demo.local");
  await page.goto("/roles/new");
  const main = page.getByRole("main");
  await main.getByLabel("Name").fill(uniq("Flash"));
  await main.getByRole("button", { name: "Create role" }).click();
  await expect(page).toHaveURL("/roles");
  await expect(main.getByRole("status")).toHaveText("Role created.");
});
