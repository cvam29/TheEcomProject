import { test, expect, type Page } from "@playwright/test";
import { loginAs, ownerApi, productAndOrder } from "./helpers";

const region = (page: Page, name: string) => page.getByRole("main").getByRole("region", { name, exact: true });
const inr = (n: number) => new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", minimumFractionDigits: n % 1 ? 2 : 0 }).format(n);
const pay = (number: string, amount: number, method = "BankTransfer") =>
  ownerApi(`/admin/orders/${number}/payments`, { method, amount, result: "Successful", reference: "NEFT-1" });

test("cancel_with_deposit_requires_refund", async ({ page }) => {
  const o = await productAndOrder(5, 1);
  await pay(o.number, 200);
  const main = page.getByRole("main");
  await loginAs(page, "owner@demo.local");
  await page.goto(`/orders/${o.number}`);
  await region(page, "Status").getByRole("link", { name: "Cancel order" }).click();
  const cancel = region(page, "Cancel order");
  await expect(cancel.getByLabel("Refund amount")).toHaveValue("200"); // pre-filled with what the order holds
  await cancel.getByLabel("Refund by").selectOption({ label: "Bank transfer" });
  await cancel.getByLabel("Reference").fill("RF-200");
  await cancel.getByRole("button", { name: `Cancel and refund ${inr(200)}` }).click();
  await expect(main.getByRole("status")).toHaveText("Order cancelled.");
  const status = region(page, "Status");
  await expect(status).toContainText("Cancelled");
  await expect(status).toContainText("Refunded");
  await expect(region(page, "Timeline")).toContainText("Refund: ₹200.00 by BankTransfer (ref RF-200)");
});

test("failed_payment_listed_not_counted", async ({ page }) => {
  const o = await productAndOrder();
  await loginAs(page, "owner@demo.local");
  await page.goto(`/orders/${o.number}?tab=payments`);
  const form = region(page, "Record payment");
  await form.getByLabel("Payment method").selectOption({ label: "UPI" });
  await form.getByLabel("Result").selectOption("Failed");
  await form.getByLabel("Reference").fill("Not received in the bank");
  await form.getByRole("button", { name: "Record payment" }).click();

  const list = region(page, "Payments");
  const row = list.getByRole("row", { name: /Not received in the bank/ });
  await expect(row).toContainText("Failed");
  await expect(row).toContainText(inr(o.total));
  await expect(list.getByText("Paid, successful payments only").locator("..")).toContainText(inr(0));
  await expect(list.getByText("Balance due").locator("..")).toContainText(inr(o.total));
  await page.goto(`/orders/${o.number}`);
  await expect(region(page, "Status")).toContainText("Unpaid");
});

test("overpayment_shows_balance_error_and_keeps_input", async ({ page }) => {
  const o = await productAndOrder();
  await loginAs(page, "owner@demo.local");
  await page.goto(`/orders/${o.number}?tab=payments`);
  const form = region(page, "Record payment");
  await form.getByLabel("Amount").fill(String(o.total + 1));
  await form.getByLabel("Reference").fill("UTR-TOO-MUCH");
  await form.getByRole("button", { name: "Record payment" }).click();
  await expect(form.getByRole("alert")).toContainText("That's more than the balance due.");
  await expect(form.getByLabel("Reference")).toHaveValue("UTR-TOO-MUCH");
  await expect(form.getByLabel("Amount")).toHaveValue(String(o.total + 1));
});

test("upi_order_shows_qr_and_link_for_balance", async ({ page }) => {
  const o = await productAndOrder(10, 2, "UPI");
  await pay(o.number, 100, "UPI");
  const due = o.total - 100;
  const main = page.getByRole("main");
  await loginAs(page, "owner@demo.local");
  await page.goto(`/orders/${o.number}?tab=payments`);
  const upi = region(page, `Collect ${inr(due)} by UPI`);
  await expect(upi.getByRole("img", { name: "UPI QR code" })).toBeVisible();
  const link = `upi://pay?pa=demostore@okhdfcbank&pn=Demo%20Store&am=${due.toFixed(2)}&cu=INR&tn=Order%20${o.number}`;
  await expect(upi.getByText(link)).toBeVisible();
  await expect(upi).toContainText("Paying to demostore@okhdfcbank");

  // the QR comes through the admin's own route (the browser never talks to the API)
  const qr = await page.request.get(`/orders/${o.number}/upi-qr`);
  expect(qr.status()).toBe(200);
  expect(qr.headers()["content-type"]).toContain("image/svg+xml");
  expect(await qr.text()).toContain("<svg");
  await expect(main.getByRole("img", { name: "UPI QR code" })).toHaveJSProperty("complete", true);
  expect(await main.getByRole("img", { name: "UPI QR code" }).evaluate((i: HTMLImageElement) => i.naturalWidth)).toBeGreaterThan(0);

  // paid in full: no balance, so no QR
  await pay(o.number, due, "UPI");
  await page.reload();
  await expect(main.getByRole("img", { name: "UPI QR code" })).toHaveCount(0);
  expect((await page.request.get(`/orders/${o.number}/upi-qr`)).status()).toBe(404);
});
