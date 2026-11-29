import { test, expect } from "@playwright/test";
import { loginAs, storeStatus, uniq } from "./helpers";

// The public store API (what a storefront calls, with the e2e stack's key) shows Active products only.
test("archiving_in_admin_hides_from_store_api", async ({ page }) => {
  const name = uniq("Visible");
  const main = page.getByRole("main");
  await loginAs(page, "owner@demo.local");
  await page.goto("/products/new");
  await expect(main.getByRole("toolbar", { name: "Description formatting" })).toBeVisible(); // hydrated
  await main.getByLabel("Name", { exact: true }).fill(name);
  await main.getByLabel("Status").selectOption("Active");
  await main.getByLabel("Product type").selectOption({ label: "Supplement" });
  await expect(main.getByLabel("Brand")).toBeVisible();
  await main.getByLabel("Category").selectOption({ label: "Vitamins" });
  await main.getByLabel("Variant 1 SKU").fill(uniq("V"));
  await main.getByLabel("Variant 1 price").fill("250");
  await main.getByLabel("HSN code").fill("2106");
  await main.getByLabel("GST rate").selectOption("18");
  await main.getByRole("button", { name: "Create product" }).click();
  await expect(page).toHaveURL("/products");

  await main.getByRole("row", { name }).getByRole("link", { name }).click();
  const slug = await main.getByLabel("Slug").inputValue();
  expect(await storeStatus(`/store/products/${slug}`)).toBe(200);

  await page.goto(`/products?q=${encodeURIComponent(name)}`);
  await main.getByRole("checkbox", { name: `Select ${name}` }).check();
  await main.getByLabel("New status for the selected products").selectOption("Archived");
  await main.getByRole("button", { name: "Apply to selected" }).click();
  await expect(main.getByRole("status")).toHaveText("Products updated.");
  expect(await storeStatus(`/store/products/${slug}`)).toBe(404);
});
