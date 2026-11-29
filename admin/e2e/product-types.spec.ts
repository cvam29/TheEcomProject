import { test, expect } from "@playwright/test";
import { createStaffWith, loginAs, uniq } from "./helpers";

test("create_product_type_with_select_attribute", async ({ page }) => {
  const type = uniq("Type");
  const main = page.getByRole("main");
  await loginAs(page, "owner@demo.local");
  await page.getByRole("navigation").getByRole("link", { name: "Product types" }).click();
  await page.getByRole("link", { name: "New product type" }).first().click();
  await main.getByLabel("Name").fill(type);
  await main.getByRole("button", { name: "Create product type" }).click();
  await expect(page).toHaveURL(/\/product-types\/[0-9a-f-]{36}$/);
  await expect(main.getByRole("status")).toHaveText("Product type created.");

  await main.getByRole("link", { name: "Add attribute" }).first().click(); // the attribute opens its own form
  await expect(main.getByLabel("Options")).toBeHidden(); // Text is the default kind
  await main.getByLabel("Kind").selectOption("Select");
  await expect(main.getByLabel("Options")).toBeVisible();
  await main.getByLabel("Kind").selectOption("Number");
  await expect(main.getByLabel("Options")).toBeHidden();
  await main.getByLabel("Kind").selectOption("Select");
  await main.getByLabel("Label").fill("Flavour");
  await main.getByLabel("Key").fill("flavour");
  await main.getByLabel("Options").fill("Chocolate\nVanilla\n");
  await main.getByLabel("Shoppers can filter by this").check();
  await main.getByRole("button", { name: "Create attribute" }).click();
  await expect(page).toHaveURL(/\/product-types\/[0-9a-f-]{36}$/);
  const row = main.getByRole("row", { name: "Flavour" });
  await expect(row).toContainText("flavour");
  await expect(row).toContainText("Select");

  await row.getByRole("link", { name: "Flavour" }).click();
  // getByRole skips the hidden, still-mounted copy of the "new attribute" form that getByLabel would also find.
  await expect(main.getByRole("textbox", { name: "Options" })).toHaveValue("Chocolate\nVanilla");
  await expect(main.getByRole("textbox", { name: "Key" })).toHaveAttribute("readonly", "");
});

test("duplicate_type_name_shows_the_field", async ({ page }) => {
  const type = uniq("Dup");
  const main = page.getByRole("main");
  await loginAs(page, "owner@demo.local");
  await page.goto("/product-types/new");
  await main.getByLabel("Name").fill(type);
  await main.getByRole("button", { name: "Create product type" }).click();
  await page.goto("/product-types/new");
  await main.getByLabel("Name").fill(type.toUpperCase());
  await main.getByRole("button", { name: "Create product type" }).click();
  await expect(main.getByLabel("Name")).toHaveAccessibleDescription(/already in use/i);
});

// The seeded "Supplement" type has the preset's demo products.
test("delete_type_in_use_shows_reason", async ({ page }) => {
  const main = page.getByRole("main");
  await loginAs(page, "owner@demo.local");
  await page.goto("/product-types");
  await main.getByRole("link", { name: "Supplement", exact: true }).click();
  await main.getByRole("button", { name: "Delete product type" }).click();
  await expect(main.getByRole("alert")).toContainText(/products use this product type/i);
  await expect(page).toHaveURL(/\/product-types\/[0-9a-f-]{36}$/);
});

test("attributes_reorder_without_javascript", async ({ browser, baseURL }) => {
  const context = await browser.newContext({ javaScriptEnabled: false, baseURL });
  const page = await context.newPage();
  const main = page.getByRole("main");
  await loginAs(page, "owner@demo.local");
  await page.goto("/product-types/new");
  await main.getByLabel("Name").fill(uniq("Ord"));
  await main.getByRole("button", { name: "Create product type" }).click();
  for (const label of ["First", "Second"]) {
    await main.getByRole("link", { name: "Add attribute" }).first().click();
    await main.getByLabel("Label").fill(label);
    await main.getByLabel("Key").fill(label.toLowerCase());
    await main.getByRole("button", { name: "Create attribute" }).click();
  }
  await main.getByRole("button", { name: "Move Second up" }).click();
  await expect(main.getByRole("row").nth(1)).toContainText("Second"); // header row is 0
  await context.close();
});

test("only_settings_managers_open_product_types", async ({ page }) => {
  const email = await createStaffWith(["products.view"]);
  await loginAs(page, email, "/products");
  await page.goto("/product-types");
  await expect(page).toHaveURL("/403");
});
