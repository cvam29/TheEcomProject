import { test, expect, type Page } from "@playwright/test";
import { createProduct, createStaffWith, loginAs, ownerApi, uniq } from "./helpers";

/** The product form has hydrated (the type select and the file input submit on change only after that). */
const hydrated = (page: Page) => expect(page.getByRole("main").getByRole("toolbar", { name: "Description formatting" })).toBeVisible();

// The seeded "Supplement" type (supplements preset): Brand (text), Goal and Diet (select), Servings (number), Expiry (text).
async function startNewProduct(page: Page, name: string) {
  const main = page.getByRole("main");
  await page.goto("/products/new");
  await hydrated(page);
  await main.getByLabel("Name", { exact: true }).fill(name);
  await main.getByLabel("Product type").selectOption({ label: "Supplement" });
  await expect(main.getByLabel("Brand")).toBeVisible(); // the type's attribute fields
  await main.getByLabel("Category").selectOption({ label: "Vitamins" });
}

test("create_product_with_type_attributes_variants_and_image", async ({ page }) => {
  const name = uniq("Whey");
  const [sku1, sku2] = [uniq("S1"), uniq("S2")];
  const main = page.getByRole("main");
  await loginAs(page, "owner@demo.local");
  await page.getByRole("navigation").getByRole("link", { name: "Products" }).click();
  await main.getByRole("link", { name: "New product" }).first().click();
  await expect(page).toHaveURL("/products/new");
  await hydrated(page);
  await main.getByLabel("Name", { exact: true }).fill(name);
  await main.getByLabel("Product type").selectOption({ label: "Supplement" });
  await main.getByLabel("Brand").fill("Acme");
  await main.getByLabel("Goal").selectOption("Energy");
  await main.getByLabel("Servings").fill("30");
  await main.getByLabel("Category").selectOption({ label: "Vitamins" });
  await main.getByLabel("Variant 1 name").fill("1 kg");
  await main.getByLabel("Variant 1 SKU").fill(sku1);
  await main.getByLabel("Variant 1 price").fill("1999");
  await main.getByLabel("Variant 1 stock").fill("5");
  await main.getByRole("button", { name: "Add variant" }).click();
  await main.getByLabel("Variant 2 SKU").fill(sku2);
  await main.getByLabel("Variant 2 price").fill("2999");
  await expect(main.getByLabel("Variant 1 SKU")).toHaveValue(sku1); // kept across the round trip
  await main.getByLabel("Add images").setInputFiles("e2e/fixtures/sample.png");
  await expect(main.getByRole("img", { name: "Product image 1" })).toBeVisible();
  await main.getByLabel("HSN code").fill("2106");
  await main.getByLabel("GST rate").selectOption("18");
  await main.getByRole("button", { name: "Create product" }).click();

  await expect(page).toHaveURL("/products");
  await expect(main.getByRole("status")).toHaveText("Product created.");
  const row = main.getByRole("row", { name });
  await expect(row).toContainText("2 variants");
  await expect(row).toContainText("Supplement");
  await expect(row).toContainText("Vitamins");

  await row.getByRole("link", { name }).click();
  await expect(main.getByLabel("Brand")).toHaveValue("Acme");
  await expect(main.getByLabel("Goal")).toHaveValue("Energy");
  await expect(main.getByLabel("Variant 2 SKU")).toHaveValue(sku2);
  await expect(main.getByLabel("Variant 1 stock")).toHaveValue("5");
  await expect(main.getByRole("img", { name: "Product image 1" })).toHaveAttribute("src", /^http.*\.png$/);
});

test("rich_text_bold_and_list_survive_save", async ({ page }) => {
  const p = await createProduct();
  const main = page.getByRole("main");
  await loginAs(page, "owner@demo.local");
  await page.goto(`/products/${p.id}`);
  await hydrated(page); // until then the field is the plain textarea, under the same name
  const editor = main.getByRole("textbox", { name: "Description" });
  await editor.click();
  await page.keyboard.press("Control+A");
  await page.keyboard.press("Delete");
  await page.keyboard.type("Strong words");
  await page.keyboard.press("Control+A");
  await main.getByRole("button", { name: "Bold" }).click();
  await page.keyboard.press("End");
  await page.keyboard.press("Enter");
  await main.getByRole("button", { name: "Bulleted list" }).click();
  await page.keyboard.type("First point");
  await expect(editor.locator("li")).toHaveText("First point");
  await main.getByRole("button", { name: "Save changes" }).click();
  await expect(page).toHaveURL("/products");

  await page.goto(`/products/${p.id}`);
  await expect(editor.locator("b, strong").first()).toContainText("Strong words");
  await expect(editor.locator("ul > li")).toContainText("First point");
});

test("changing_type_warns_before_dropping_values", async ({ page }) => {
  const type = uniq("Plain");
  await ownerApi("/admin/product-types", { name: type });
  const p = await createProduct(); // Supplement, Brand = "Test brand"
  const main = page.getByRole("main");
  await loginAs(page, "owner@demo.local");
  await page.goto(`/products/${p.id}`);
  await hydrated(page);
  await main.getByLabel("Product type").selectOption({ label: type });
  const warning = main.getByText(/Saving drops these values/);
  await expect(warning).toContainText("Brand");
  await expect(warning).toContainText("Test brand");
  await expect(main.getByLabel("Brand")).toHaveCount(0);

  await main.getByLabel("Product type").selectOption({ label: "Supplement" }); // changing back restores the value
  await expect(main.getByLabel("Brand")).toHaveValue("Test brand");
  await expect(main.getByText(/Saving drops these values/)).toHaveCount(0);

  await main.getByLabel("Product type").selectOption({ label: type });
  await main.getByRole("button", { name: "Save changes" }).click();
  await expect(page).toHaveURL("/products");
  await page.goto(`/products/${p.id}`);
  await expect(main.getByLabel("Product type")).toHaveValue(/.+/);
  await expect(main.getByLabel("Product type").locator("option:checked")).toHaveText(type);
  await expect(main.getByLabel("Brand")).toHaveCount(0);
});

test("stale_stock_edit_shows_conflict_message", async ({ page, context }) => {
  const p = await createProduct(uniq("Stale"), 10);
  await loginAs(page, "owner@demo.local");
  const other = await context.newPage();
  await page.goto(`/products/${p.id}`);
  await other.goto(`/products/${p.id}`);

  await page.getByRole("main").getByLabel("Variant 1 stock").fill("7");
  await page.getByRole("main").getByRole("button", { name: "Save changes" }).click();
  await expect(page).toHaveURL("/products");

  const main = other.getByRole("main");
  await main.getByLabel("Variant 1 stock").fill("8");
  await main.getByRole("button", { name: "Save changes" }).click();
  await expect(main.getByRole("alert")).toContainText("Someone else changed this stock since you opened it. Reload to see the latest.");
  await expect(other).toHaveURL(`/products/${p.id}`);
});

test("tax_fields_required_message_when_gstin_store", async ({ page }) => {
  const main = page.getByRole("main");
  await loginAs(page, "owner@demo.local");
  await startNewProduct(page, uniq("Tax"));
  await main.getByLabel("Variant 1 SKU").fill(uniq("T"));
  await main.getByLabel("Variant 1 price").fill("100");
  await main.getByRole("button", { name: "Create product" }).click();
  await expect(main.getByLabel("HSN code")).toHaveAccessibleDescription(/required for a GST-registered store/);
  await expect(main.getByLabel("GST rate")).toHaveAccessibleDescription(/required for a GST-registered store/);
  await expect(page).toHaveURL("/products/new");
});

test("archive_from_list", async ({ page }) => {
  const p = await createProduct(uniq("Arch"));
  const main = page.getByRole("main");
  await loginAs(page, "owner@demo.local");
  await page.goto(`/products?q=${p.name}`);
  const row = main.getByRole("row", { name: p.name });
  await expect(row).toContainText("Draft");
  await row.getByRole("checkbox", { name: `Select ${p.name}` }).check();
  await main.getByLabel("New status for the selected products").selectOption("Archived");
  await main.getByRole("button", { name: "Apply to selected" }).click();
  await expect(main.getByRole("status")).toHaveText("Products updated.");
  await page.goto(`/products?q=${p.name}`);
  await expect(main.getByRole("row", { name: p.name })).toContainText("Archived");
});

// The spec's no-JS fallbacks: "Add variant" and the product-type select post the form with an intent, and the server
// re-renders it with the posted values kept.
test("add_variant_and_change_type_without_javascript", async ({ browser, baseURL }) => {
  const context = await browser.newContext({ javaScriptEnabled: false, baseURL });
  const page = await context.newPage();
  const main = page.getByRole("main");
  const name = uniq("NoJs");
  await loginAs(page, "owner@demo.local");
  await page.goto("/products/new");
  await main.getByLabel("Name", { exact: true }).fill(name);
  await main.getByLabel("Product type").selectOption({ label: "Supplement" });
  await main.getByRole("button", { name: "Change type" }).click();
  await expect(main.getByLabel("Name", { exact: true })).toHaveValue(name);
  await main.getByLabel("Brand").fill("Plain HTML");
  await main.getByLabel("Category").selectOption({ label: "Vitamins" });
  await main.getByLabel("Variant 1 SKU").fill(uniq("N1"));
  await main.getByLabel("Variant 1 price").fill("10");
  await main.getByRole("button", { name: "Add variant" }).click();
  await expect(main.getByLabel("Variant 2 SKU")).toBeVisible();
  await expect(main.getByLabel("Brand")).toHaveValue("Plain HTML");
  await main.getByLabel("Variant 2 SKU").fill(uniq("N2"));
  await main.getByLabel("Variant 2 price").fill("20");
  await main.getByLabel("Description").fill("<p>Written <strong>by hand</strong></p>"); // the plain textarea of HTML
  await main.getByLabel("HSN code").fill("2106");
  await main.getByLabel("GST rate").selectOption("5");
  await main.getByRole("button", { name: "Create product" }).click();
  await expect(page).toHaveURL(/\/products(\?|$)/); // without JavaScript ?saved= stays in the address
  await expect(main.getByRole("row", { name })).toContainText("2 variants");
  await context.close();
});

test("staff_sees_products_read_only", async ({ page }) => {
  const p = await createProduct(uniq("Ro"));
  const email = await createStaffWith(["products.view"]);
  const main = page.getByRole("main");
  await loginAs(page, email, "/products");
  await expect(main.getByRole("link", { name: "New product" })).toHaveCount(0);
  await expect(main.getByRole("button", { name: "Apply to selected" })).toHaveCount(0);
  await page.goto(`/products/${p.id}`);
  await expect(main.getByLabel("Name", { exact: true })).toBeDisabled();
  await expect(main.getByRole("button", { name: "Save changes" })).toHaveCount(0);
  await expect(main.getByRole("button", { name: "Delete product" })).toHaveCount(0);
  await page.goto("/products/new");
  await expect(page).toHaveURL("/403");
});
