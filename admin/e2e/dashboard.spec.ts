import { test, expect, type Page } from "@playwright/test";
import { createStaffWith, firstVariant, loginAs, ownerApi, placeGuestOrder, uniq } from "./helpers";

const region = (page: Page, name: string) => page.getByRole("main").getByRole("region", { name, exact: true });

test("dashboard_shows_low_stock_and_latest", async ({ page }) => {
  const [types, cats] = await Promise.all([
    ownerApi<{ id: string; name: string }[]>("/admin/product-types"),
    ownerApi<{ id: string; slug: string }[]>("/admin/categories"),
  ]);
  const name = uniq("Low");
  // stock 0 under a huge threshold sorts first in the list (stock ascending, then threshold descending)
  const low = await ownerApi<{ id: string }>("/admin/products", {
    productTypeId: types.find((t) => t.name === "Supplement")!.id,
    categoryId: cats.find((c) => c.slug === "vitamins")!.id,
    name,
    status: "Active",
    hsnCode: "2106",
    gstRate: 18,
    attributes: { brand: "Test brand" },
    variants: [{ sku: uniq("LOW"), name: "90 capsules", price: 499, stock: 1, lowStockThreshold: 999999 }],
  });
  const order = await placeGuestOrder(await firstVariant(low.id), `${uniq("dash")}@example.com`); // takes the last unit

  const main = page.getByRole("main");
  await loginAs(page, "owner@demo.local");
  await expect(main.getByRole("heading", { level: 1 })).toHaveText("Dashboard");
  const sales = region(page, "Sales");
  await expect(sales).toContainText("revenue, last 7 days");
  await expect(sales).toContainText("revenue, last 30 days");
  await expect(sales).toContainText("orders, last 7 days");
  await expect(sales).toContainText(/waiting to be confirmed/);

  const stock = region(page, "Low stock");
  const row = stock.getByRole("row", { name: new RegExp(name) });
  await expect(row).toContainText("90 capsules");
  await expect(row).toContainText("0");
  await row.getByRole("link").click();
  await expect(page).toHaveURL(`/products/${low.id}`);

  await page.goto("/");
  const latest = region(page, "Latest orders");
  await expect(latest.getByRole("row", { name: `#${order.number}` })).toContainText("Pending");
  await latest.getByRole("link", { name: `#${order.number}` }).click();
  await expect(main.getByRole("heading", { level: 1 })).toHaveText(`Order #${order.number}`);
});

test("dashboard_needs_orders_view", async ({ page }) => {
  const email = await createStaffWith(["products.view"]);
  await loginAs(page, email, "/products");
  await page.goto("/");
  await expect(page).toHaveURL("/products");
});
