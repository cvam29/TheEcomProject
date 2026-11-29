import { test, expect, type Page } from "@playwright/test";
import { createProduct, customerApi, firstVariant, loginAs, loginStatus, newCustomer, placeGuestOrder, uniq } from "./helpers";

const region = (page: Page, name: string) => page.getByRole("main").getByRole("region", { name, exact: true });

async function openCustomer(page: Page, email: string) {
  const main = page.getByRole("main");
  await page.goto("/customers");
  await main.getByRole("searchbox", { name: "Search by name or email" }).fill(email);
  await main.getByRole("button", { name: "Search" }).click();
  await main.getByRole("row", { name: email }).getByRole("link").click();
  await expect(main.getByRole("heading", { level: 1 })).toHaveText(email); // registered shoppers have no name yet
}

test("customer_tabs_overview_and_addresses", async ({ page }) => {
  const c = await newCustomer();
  const home = await customerApi<{ id: string }>(c.token, "/store/me/addresses", {
    label: "Home", fullName: "Ananya Rao", phone: "9820014471", line1: "14 Lake View Road", line2: "Indiranagar", city: "Bengaluru", stateCode: "29", pincode: "560038",
  });
  await customerApi(c.token, "/store/me/addresses", {
    label: "Parents", fullName: "Leela Rao", phone: "9444061825", line1: "22 Temple Street", city: "Chennai", stateCode: "33", pincode: "600004",
  });
  const p = await createProduct(uniq("Bought"), 5, "Active");
  const order = await placeGuestOrder(await firstVariant(p.id), c.email, { token: c.token, addressId: home.id });

  const main = page.getByRole("main");
  await loginAs(page, "owner@demo.local");
  await openCustomer(page, c.email);
  const orders = region(page, "Orders");
  await expect(orders.getByRole("row", { name: `#${order.number}` })).toContainText("Pending");
  await expect(region(page, "Details")).toContainText(c.email);

  await main.getByRole("link", { name: "Addresses" }).click();
  const homeCard = region(page, "Home");
  await expect(homeCard).toContainText("Default");
  await expect(homeCard).toContainText("14 Lake View Road, Indiranagar");
  await expect(homeCard).toContainText("Bengaluru 560038, Karnataka");
  await expect(region(page, "Parents")).toContainText("Chennai 600004, Tamil Nadu");

  // the order links back to its customer
  await page.goto(`/orders/${order.number}`);
  await region(page, "Customer").getByRole("link", { name: c.email }).click();
  await expect(main.getByRole("heading", { level: 1 })).toHaveText(c.email);
});

test("block_customer", async ({ page }) => {
  const c = await newCustomer();
  const main = page.getByRole("main");
  await loginAs(page, "owner@demo.local");
  await openCustomer(page, c.email);
  await region(page, "Access").getByLabel("Blocked").check();
  await region(page, "Access").getByRole("button", { name: "Save changes" }).click();
  await expect(main.getByRole("status")).toHaveText("Customer blocked.");
  expect(await loginStatus(c.email)).toBe(401);

  await page.goto("/customers");
  await main.getByRole("searchbox", { name: "Search by name or email" }).fill(c.email);
  await main.getByRole("button", { name: "Search" }).click();
  await expect(main.getByRole("row", { name: c.email })).toContainText("Blocked");
});

test("staff_views_customers_without_block", async ({ page }) => {
  const c = await newCustomer();
  await loginAs(page, "staff@demo.local"); // seeded Staff: customers.view, not manage
  await openCustomer(page, c.email);
  await expect(region(page, "Access")).toContainText("Active");
  await expect(page.getByRole("main").getByLabel("Blocked")).toHaveCount(0);
});
