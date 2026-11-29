import { test, expect } from "@playwright/test";
import { createProduct, loginAs, ownerApi, placeGuestOrder, uniq } from "./helpers";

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
  await main.getByRole("searchbox", { name: "Search by email" }).fill(email);
  await main.getByRole("button", { name: "Search" }).click();
  const row = main.getByRole("row", { name: `#${order.number}` });
  await expect(row).toContainText(email);
  await expect(row).toContainText("Pending");
  await expect(row).toContainText("Unpaid");
  await expect(row.getByRole("link", { name: `#${order.number}` })).toHaveAttribute("href", `/orders/${order.number}`);

  await main.getByRole("link", { name: "Shipped" }).click(); // tabs keep the search
  await expect(main.getByRole("row", { name: `#${order.number}` })).toHaveCount(0);
});
