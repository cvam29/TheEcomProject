import { test, expect } from "@playwright/test";
import { createProduct, firstVariant, loginAs, newCustomer, ownerApi, placeGuestOrder, uniq } from "./helpers";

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

test("orders_list_filters_by_payment_and_dates", async ({ page }) => {
  const p = await createProduct(uniq("Filtered"), 10, "Active");
  const variantId = await firstVariant(p.id);
  const tag = uniq("filter").toLowerCase();
  const paid = await placeGuestOrder(variantId, `${tag}-paid@example.com`);
  const unpaid = await placeGuestOrder(variantId, `${tag}-unpaid@example.com`);
  await ownerApi(`/admin/orders/${paid.number}/payments`, { method: "COD", amount: paid.total, result: "Successful" });
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });

  const main = page.getByRole("main");
  await loginAs(page, "owner@demo.local");
  await page.goto(`/orders?q=${tag}`);
  await expect(main.getByRole("row", { name: `#${unpaid.number}` })).toBeVisible();
  await main.getByLabel("Payment").selectOption({ label: "Paid" });
  await main.getByLabel("From").fill(today);
  await main.getByLabel("To").fill(today);
  await main.getByRole("button", { name: "Search" }).click();
  await expect(main.getByRole("row", { name: `#${paid.number}` })).toBeVisible();
  await expect(main.getByRole("row", { name: `#${unpaid.number}` })).toHaveCount(0);
  await main.getByRole("link", { name: "Pending" }).click(); // the status tabs keep the other filters
  await expect(page).toHaveURL(new RegExp(`payment=Paid.*from=${today}|from=${today}.*payment=Paid`));

  await page.goto(`/orders?q=${tag}&from=2020-01-01&to=2020-01-02`);
  await expect(main.getByText("No orders match")).toBeVisible();
});

test("orders_list_marks_guest_orders", async ({ page }) => {
  const p = await createProduct(uniq("Chip"), 10, "Active");
  const variantId = await firstVariant(p.id);
  const tag = uniq("chip").toLowerCase();
  const guest = await placeGuestOrder(variantId, `${tag}-guest@example.com`);
  const shopper = await newCustomer();
  const mine = await placeGuestOrder(variantId, shopper.email, { token: shopper.token });

  const main = page.getByRole("main");
  await loginAs(page, "owner@demo.local");
  await page.goto("/orders");
  await expect(main.getByRole("row", { name: `#${guest.number}` }).getByText("Guest", { exact: true })).toBeVisible();
  await expect(main.getByRole("row", { name: `#${mine.number}` })).not.toContainText("Guest");
});
