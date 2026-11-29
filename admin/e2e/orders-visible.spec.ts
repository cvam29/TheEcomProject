import { test, expect } from "@playwright/test";
import { createProduct, firstVariant, loginAs, ownerApi, placeGuestOrder, uniq } from "./helpers";

test("api_placed_guest_order_appears_in_admin", async ({ page }) => {
  const p = await createProduct(uniq("Ordered"), 5, "Active");
  const { variants } = await ownerApi<{ variants: { id: string }[] }>(`/admin/products/${p.id}`);
  const email = `${uniq("guest")}@example.com`;
  const order = await placeGuestOrder(variants[0].id, email);

  const main = page.getByRole("main");
  await loginAs(page, "owner@demo.local");
  await page.getByRole("navigation").getByRole("link", { name: "Orders" }).click();
  await main.getByRole("link", { name: "Pending" }).click();
  await expect(page).toHaveURL(/status=Pending/);
  await main.getByRole("searchbox", { name: "Search by email or order number" }).fill(email);
  await main.getByRole("button", { name: "Search" }).click();
  const row = main.getByRole("row", { name: `#${order.number}` });
  await expect(row).toContainText(email);
  await expect(row).toContainText("Pending");
  await expect(row).toContainText("Unpaid");
  await expect(row.getByRole("link", { name: `#${order.number}` })).toHaveAttribute("href", `/orders/${order.number}`);

  await main.getByRole("link", { name: "Shipped" }).click(); // tabs keep the search
  await expect(main.getByRole("row", { name: `#${order.number}` })).toHaveCount(0);
});

test("orders_list_pages_through_results", async ({ page }) => {
  const p = await createProduct(uniq("Paged"), 50, "Active");
  const variantId = await firstVariant(p.id);
  const tag = uniq("pager").toLowerCase();
  for (let i = 0; i < 21; i++) await placeGuestOrder(variantId, `${tag}-${i}@example.com`);

  const main = page.getByRole("main");
  await loginAs(page, "owner@demo.local");
  await page.goto(`/orders?q=${tag}`);
  await expect(main.getByText("1–20 of 21")).toBeVisible();
  await expect(main.getByRole("row", { name: `${tag}-0@` })).toHaveCount(0); // the oldest is on page 2
  await main.getByRole("link", { name: "Next" }).click();
  await expect(page).toHaveURL(/page=2/);
  await expect(main.getByText("21–21 of 21")).toBeVisible();
  await expect(main.getByRole("row", { name: `${tag}-0@` })).toBeVisible();
  await main.getByRole("link", { name: "Previous" }).click();
  await expect(main.getByText("1–20 of 21")).toBeVisible();
});
