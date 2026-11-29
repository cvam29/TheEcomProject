import { readFileSync } from "node:fs";
import { test, expect } from "@playwright/test";
import { loginAs, ownerApi, productAndOrder } from "./helpers";

const ship = async (number: string) => {
  await ownerApi(`/admin/orders/${number}/status`, { status: "Confirmed" }, "PATCH");
  await ownerApi(`/admin/orders/${number}/status`, { status: "Shipped" }, "PATCH");
};

test("invoice_tab_shows_preview_before_ship", async ({ page }) => {
  const { number } = await productAndOrder();
  const main = page.getByRole("main");
  await loginAs(page, "owner@demo.local");
  await page.goto(`/orders/${number}?tab=invoice`);

  await expect(main.getByRole("heading", { name: "Tax invoice Preview" })).toBeVisible();
  await expect(main.getByText("Preview", { exact: true })).toBeVisible();
  await expect(main.getByText("Given when the order ships")).toBeVisible();
  await expect(main.getByRole("button", { name: "Download PDF" })).toBeDisabled();
  await expect(main.getByText("29ABCDE1234F1Z5").first()).toBeVisible();
  const table = main.getByRole("table");
  await expect(table.getByRole("columnheader", { name: "HSN" })).toBeVisible();
  await expect(table.getByRole("columnheader", { name: /^CGST/ })).toBeVisible();
  await expect(table.getByRole("columnheader", { name: /^SGST/ })).toBeVisible();
  await expect(table.getByRole("columnheader", { name: /^IGST/ })).toHaveCount(0);
  await expect(table.getByRole("cell", { name: "2106" }).first()).toBeVisible();
  await expect(main).not.toContainText("Rounding");
  await expect(main.getByText(/^Rupees .* only\.?$/)).toBeVisible();
});

test("ship_then_download_invoice", async ({ page, request }) => {
  const { number } = await productAndOrder();
  await ship(number);
  const main = page.getByRole("main");
  await loginAs(page, "owner@demo.local");
  await page.goto(`/orders/${number}?tab=invoice`);

  await expect(main.getByText("Preview", { exact: true })).toHaveCount(0);
  await expect(main.getByText(/INV\d{2}-\d{2}-\d{6}/).first()).toBeVisible();
  const [download] = await Promise.all([page.waitForEvent("download"), main.getByRole("link", { name: "Download PDF" }).click()]);
  expect(download.suggestedFilename()).toMatch(/^INV\d{2}-\d{2}-\d{6}\.pdf$/);
  expect(readFileSync((await download.path())!).subarray(0, 5).toString()).toBe("%PDF-");

  // the route is not an open proxy
  const anon = await request.get(`/orders/${number}/invoice.pdf`, { maxRedirects: 0 });
  expect(anon.status()).not.toBe(200);
});

test("inter_state_order_shows_igst_columns", async ({ page }) => {
  const { number } = await productAndOrder(10, 1, "COD", "27");
  const main = page.getByRole("main");
  await loginAs(page, "owner@demo.local");
  await page.goto(`/orders/${number}?tab=invoice`);

  const table = main.getByRole("table");
  await expect(table.getByRole("columnheader", { name: /^IGST/ })).toBeVisible();
  await expect(table.getByRole("columnheader", { name: /^CGST/ })).toHaveCount(0);
  await expect(table.getByRole("columnheader", { name: /^SGST/ })).toHaveCount(0);
  await expect(main.getByText("Maharashtra (27)")).toBeVisible();
});
