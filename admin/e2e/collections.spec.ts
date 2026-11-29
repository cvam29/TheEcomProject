import { test, expect } from "@playwright/test";
import { createProduct, loginAs, ownerApi, uniq } from "./helpers";

test("create_collection_add_reorder_remove_products", async ({ page }) => {
  const a = await createProduct(uniq("Coll A"));
  const b = await createProduct(uniq("Coll B"));
  const name = uniq("Best sellers");
  const main = page.getByRole("main");
  await loginAs(page, "owner@demo.local");
  await page.getByRole("navigation").getByRole("link", { name: "Collections" }).click();
  await main.getByRole("link", { name: "New collection" }).first().click();
  await main.getByLabel("Name").fill(name);
  await main.getByRole("button", { name: "Create collection" }).click();
  await expect(page).toHaveURL(/\/collections\/[0-9a-f-]{36}$/); // products are added next
  await expect(main.getByRole("status")).toHaveText("Collection created.");

  const products = main.getByRole("region", { name: "Products" });
  for (const p of [a, b]) {
    await products.getByLabel("Search products to add").fill(p.name);
    await products.getByRole("button", { name: "Search" }).click();
    await products.getByRole("button", { name: `Add ${p.name}` }).click();
    await expect(products.getByRole("row", { name: p.name })).toBeVisible();
  }
  const order = async () => (await products.getByRole("row").allTextContents()).slice(1).map((t) => (t.includes(a.name) ? "a" : t.includes(b.name) ? "b" : "?"));
  expect(await order()).toEqual(["a", "b"]);

  await products.getByRole("button", { name: `Move ${b.name} up` }).click();
  await expect.poll(order).toEqual(["b", "a"]);
  await page.reload();
  expect(await order()).toEqual(["b", "a"]);

  await products.getByRole("button", { name: `Remove ${a.name}` }).click();
  await expect(products.getByRole("row", { name: a.name })).toHaveCount(0);
  await expect(products.getByRole("row", { name: b.name })).toBeVisible();

  await page.goto("/collections");
  await expect(main.getByRole("row", { name })).toContainText("1");
});

test("product_editor_collection_picker_updates_membership", async ({ page }) => {
  const c = await ownerApi<{ id: string; name: string }>("/admin/collections", { name: uniq("Picked") });
  const p = await createProduct(uniq("Member"));
  const main = page.getByRole("main");
  await loginAs(page, "owner@demo.local");

  await page.goto(`/products/${p.id}`);
  await main.getByRole("region", { name: "Collections" }).getByRole("checkbox", { name: c.name }).check();
  await main.getByRole("button", { name: "Save changes" }).click();
  await expect(page).toHaveURL("/products");
  await page.goto(`/collections/${c.id}`);
  await expect(main.getByRole("region", { name: "Products" }).getByRole("row", { name: p.name })).toBeVisible();

  await page.goto(`/products/${p.id}`);
  await expect(main.getByRole("checkbox", { name: c.name })).toBeChecked();
  await main.getByRole("checkbox", { name: c.name }).uncheck();
  await main.getByRole("button", { name: "Save changes" }).click();
  await expect(page).toHaveURL("/products");
  await page.goto(`/collections/${c.id}`);
  await expect(main.getByRole("region", { name: "Products" }).getByRole("row", { name: p.name })).toHaveCount(0);
});

// The list's buttons sit inside the collection's form but post their own small forms (form="…"); no JavaScript needed.
test("collection_products_without_javascript", async ({ browser, baseURL }) => {
  const c = await ownerApi<{ id: string }>("/admin/collections", { name: uniq("NoJs") });
  const p = await createProduct(uniq("Plain"));
  const context = await browser.newContext({ javaScriptEnabled: false, baseURL });
  const page = await context.newPage();
  const products = page.getByRole("main").getByRole("region", { name: "Products" });
  await loginAs(page, "owner@demo.local");
  await page.goto(`/collections/${c.id}`);
  await products.getByLabel("Search products to add").fill(p.name);
  await products.getByLabel("Search products to add").press("Enter");
  await products.getByRole("button", { name: `Add ${p.name}` }).click();
  await expect(products.getByRole("row", { name: p.name })).toBeVisible();
  await products.getByRole("button", { name: `Remove ${p.name}` }).click();
  await expect(products.getByRole("row", { name: p.name })).toHaveCount(0);
  await context.close();
});
