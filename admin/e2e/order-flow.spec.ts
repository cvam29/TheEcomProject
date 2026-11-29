import { test, expect, type Page } from "@playwright/test";
import { createStaffWith, loginAs, ownerApi, productAndOrder } from "./helpers";

const region = (page: Page, name: string) => page.getByRole("main").getByRole("region", { name, exact: true });
const stockOf = async (productId: string) => (await ownerApi<{ variants: { stock: number }[] }>(`/admin/products/${productId}`)).variants[0].stock;

test("full_order_lifecycle", async ({ page }) => {
  const o = await productAndOrder(3, 2);
  const main = page.getByRole("main");
  await loginAs(page, "owner@demo.local");
  await page.goto(`/products/${o.product.id}`);
  await expect(main.getByLabel("Variant 1 stock")).toHaveValue("1");

  await page.goto("/orders");
  await main.getByRole("link", { name: `#${o.number}` }).click();
  await expect(main.getByRole("heading", { level: 1 })).toHaveText(`Order #${o.number}`);
  const status = region(page, "Status");
  await expect(status).toContainText("Pending");
  await status.getByRole("button", { name: "Mark as confirmed" }).click();
  await expect(status).toContainText("Confirmed");

  await main.getByRole("link", { name: "Payments" }).click();
  const pay = region(page, "Record payment");
  await expect(pay.getByLabel("Amount")).toHaveValue(String(o.total)); // the balance due
  await pay.getByLabel("Payment method").selectOption({ label: "Cash on delivery" });
  await pay.getByRole("button", { name: "Record payment" }).click();
  await expect(main.getByRole("status")).toHaveText("Payment recorded.");
  await expect(region(page, "Payments")).toContainText("Successful");

  await main.getByRole("link", { name: "General" }).click();
  await expect(status.getByText("Paid", { exact: true })).toBeVisible();
  await status.getByRole("button", { name: "Mark as shipped" }).click();
  await expect(status).toContainText("Shipped");
  await status.getByRole("button", { name: "Mark as delivered" }).click();
  await expect(status).toContainText("Delivered");
  await expect(status.getByRole("button")).toHaveCount(0); // nothing follows Delivered

  const timeline = region(page, "Timeline");
  for (const step of ["Order placed", "Status changed: Pending → Confirmed", "Payment received", "Status changed: Confirmed → Shipped", "Status changed: Shipped → Delivered"])
    await expect(timeline).toContainText(step);
  await expect(timeline.getByRole("listitem").first()).toContainText("Shipped → Delivered"); // newest first
});

test("cancel_unpaid_restocks", async ({ page }) => {
  const o = await productAndOrder(5, 2);
  expect(await stockOf(o.product.id)).toBe(3);
  const main = page.getByRole("main");
  await loginAs(page, "owner@demo.local");
  await page.goto(`/orders/${o.number}`);
  await region(page, "Status").getByRole("link", { name: "Cancel order" }).click();
  const cancel = region(page, "Cancel order");
  await expect(cancel).toContainText("Cancelling puts the items back in stock");
  await expect(cancel.getByLabel("Refund amount")).toHaveCount(0); // nothing paid, nothing to refund
  await cancel.getByRole("button", { name: "Cancel order" }).click();
  await expect(main.getByRole("status")).toHaveText("Order cancelled.");
  await expect(region(page, "Status")).toContainText("Cancelled");
  expect(await stockOf(o.product.id)).toBe(5);
});

test("edit_shipping_state_adds_timeline_entry", async ({ page }) => {
  const o = await productAndOrder();
  const main = page.getByRole("main");
  await loginAs(page, "owner@demo.local");
  await page.goto(`/orders/${o.number}?tab=shipping`);
  const address = region(page, "Delivery address");
  await expect(address.getByLabel("City")).toHaveValue("Bengaluru");
  await address.getByLabel("State").selectOption({ label: "Maharashtra" });
  await address.getByLabel("City").fill("Mumbai");
  await address.getByLabel("PIN code").fill("400001");
  await address.getByRole("button", { name: "Save address" }).click();
  // the event text, with the GST note: Karnataka (29) is the store's state, so the split moves from CGST+SGST to IGST
  await expect(main.getByRole("status")).toHaveText("Delivery address changed (state 29 → 27; tax split changed)");
  await expect(address.getByLabel("City")).toHaveValue("Mumbai");

  await main.getByRole("link", { name: "General" }).click();
  const entry = region(page, "Timeline").getByRole("listitem").filter({ hasText: "Delivery address changed" });
  await expect(entry).toContainText("state 29 → 27; tax split changed");
  await expect(entry).toContainText("owner@demo.local");
});

test("add_staff_note_appears_in_timeline", async ({ page }) => {
  const o = await productAndOrder();
  await loginAs(page, "owner@demo.local");
  await page.goto(`/orders/${o.number}`);
  const timeline = region(page, "Timeline");
  await timeline.getByLabel("Note").fill("Customer asked for delivery after 6 pm.");
  await timeline.getByRole("button", { name: "Add note" }).click();
  const first = timeline.getByRole("listitem").first();
  await expect(first).toContainText("Customer asked for delivery after 6 pm.");
  await expect(first).toContainText("owner@demo.local");
  await expect(timeline.getByLabel("Note")).toHaveValue(""); // ready for the next note
});

test("add_note_and_change_status_without_javascript", async ({ browser, baseURL }) => {
  const o = await productAndOrder();
  const context = await browser.newContext({ javaScriptEnabled: false, baseURL });
  const page = await context.newPage();
  await loginAs(page, "owner@demo.local");
  await page.goto(`/orders/${o.number}`);
  await region(page, "Timeline").getByLabel("Note").fill("Typed without JavaScript");
  await region(page, "Timeline").getByRole("button", { name: "Add note" }).click();
  await expect(region(page, "Timeline")).toContainText("Typed without JavaScript");
  await region(page, "Status").getByRole("button", { name: "Mark as confirmed" }).click();
  await expect(region(page, "Status")).toContainText("Confirmed");
  await context.close();
});

test("view_only_staff_sees_order_read_only", async ({ page }) => {
  const o = await productAndOrder(10, 1, "UPI");
  const email = await createStaffWith(["orders.view"]);
  const main = page.getByRole("main");
  await loginAs(page, email);
  await page.goto(`/orders/${o.number}`);
  await expect(region(page, "Status")).toContainText("Pending");
  await expect(main.getByRole("button")).toHaveCount(0);
  await expect(main.getByRole("link", { name: "Cancel order" })).toHaveCount(0);
  await expect(main.getByLabel("Note")).toHaveCount(0);
  await page.goto(`/orders/${o.number}?tab=payments`);
  await expect(region(page, "Record payment")).toHaveCount(0);
  await expect(main.getByRole("img", { name: "UPI QR code" })).toBeVisible(); // viewing the QR needs orders.view only
  await page.goto(`/orders/${o.number}?tab=shipping`);
  await expect(main.getByLabel("City")).toBeDisabled();
});
