import { test, expect } from "@playwright/test";
import { createStaffWith, DEMO_PASSWORD, loginAs, uniq } from "./helpers";

test("owner_creates_role_and_staff_member", async ({ page }) => {
  const role = uniq("Editor");
  const email = `${uniq("ed")}@demo.local`;
  await loginAs(page, "owner@demo.local");

  await page.getByRole("navigation").getByRole("link", { name: "Roles" }).click();
  await page.getByRole("link", { name: "New role" }).click();
  await page.getByRole("main").getByLabel("Name").fill(role);
  await page.getByRole("main").getByLabel("Products: manage").check();
  await page.getByRole("main").getByRole("button", { name: "Create role" }).click();
  await expect(page).toHaveURL("/roles");
  await expect(page.getByRole("row", { name: role })).toContainText("Products: manage");

  await page.getByRole("navigation").getByRole("link", { name: "Staff" }).click();
  await page.getByRole("link", { name: "New staff member" }).click();
  await page.getByRole("main").getByLabel("Email").fill(email);
  await page.getByRole("main").getByLabel("Full name").fill("Ed Itor");
  await page.getByRole("main").getByLabel("Password").fill(DEMO_PASSWORD);
  await page.getByRole("main").getByLabel(role).check();
  await page.getByRole("main").getByRole("button", { name: "Create staff member" }).click();
  await expect(page).toHaveURL("/staff");
  await expect(page.getByRole("row", { name: email })).toContainText(role);

  await page.getByRole("button", { name: "Log out" }).click();
  await loginAs(page, email, "/products"); // no orders.view, so no Dashboard: lands on the first section it has
  const nav = page.getByRole("navigation");
  await expect(nav.getByRole("link", { name: "Products" })).toBeVisible();
  await expect(nav.getByRole("link", { name: "Staff" })).toHaveCount(0);
  await expect(nav.getByRole("link", { name: "Roles" })).toHaveCount(0);
});

test("staff_user_visiting_roles_sees_403_page", async ({ page }) => {
  await loginAs(page, "staff@demo.local");
  await page.goto("/roles");
  await expect(page).toHaveURL("/403");
  await expect(page.getByRole("heading", { name: "No access" })).toBeVisible();
});

test("owner_blocks_staff_member_who_then_cannot_log_in", async ({ page }) => {
  const email = `${uniq("blk")}@demo.local`;
  const main = page.getByRole("main");
  await loginAs(page, "owner@demo.local");
  await page.goto("/staff/new");
  await main.getByLabel("Email").fill(email);
  await main.getByLabel("Full name").fill("To Block");
  await main.getByLabel("Password").fill(DEMO_PASSWORD);
  await main.getByLabel("Staff", { exact: true }).check();
  await main.getByRole("button", { name: "Create staff member" }).click();
  await expect(page).toHaveURL("/staff");

  await main.getByRole("row", { name: email }).getByRole("link").click(); // the row links from the name column
  await main.getByLabel("Blocked").check();
  await main.getByRole("button", { name: "Save changes" }).click();
  await expect(main.getByRole("row", { name: email })).toContainText("Blocked");

  await page.getByRole("button", { name: "Log out" }).click();
  await page.goto("/login");
  await main.getByLabel("Email").fill(email);
  await main.getByLabel("Password").fill(DEMO_PASSWORD);
  await main.getByRole("button", { name: "Log in" }).click();
  await expect(main.getByRole("alert").filter({ hasText: "Email or password is incorrect." })).toBeVisible();
  await expect(main.getByLabel("Email")).toHaveValue(email); // input survives the error
});

test("owner_role_is_read_only", async ({ page }) => {
  await loginAs(page, "owner@demo.local");
  await page.goto("/roles");
  await page.getByRole("main").getByRole("link", { name: "Owner", exact: true }).click();
  await expect(page.getByRole("main").getByLabel("Name")).toBeDisabled();
  await expect(page.getByRole("main").getByRole("button", { name: "Save" })).toHaveCount(0);
});

test("user_without_sections_sees_plain_message", async ({ page }) => {
  const email = await createStaffWith([]);
  await loginAs(page, email);
  await expect(page.getByRole("main")).toContainText(
    "Your account has no sections yet. Ask the store owner to give your role permissions.",
  );
});

test("editor_visiting_dashboard_goes_to_products", async ({ page }) => {
  const email = await createStaffWith(["products.manage"]);
  await loginAs(page, email, "/products");
  await page.goto("/");
  await expect(page).toHaveURL("/products");
});

test("editor_403_back_link_goes_to_products", async ({ page }) => {
  const email = await createStaffWith(["products.manage"]);
  await loginAs(page, email, "/products");
  await page.goto("/roles");
  await expect(page).toHaveURL("/403");
  await page.getByRole("link", { name: "Back to Products" }).click();
  await expect(page).toHaveURL("/products");
});
