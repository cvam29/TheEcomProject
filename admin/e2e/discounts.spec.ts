import { test, expect } from "@playwright/test";
import { createProduct, createStaffWith, firstVariant, loginAs, ownerApi, placeGuestOrder, uniq } from "./helpers";

const code = () => uniq("SAVE").toUpperCase();

test("create_percent_discount_with_window", async ({ page }) => {
  const c = code();
  const main = page.getByRole("main");
  await loginAs(page, "owner@demo.local");
  await page.getByRole("navigation").getByRole("link", { name: "Discounts" }).click();
  await main.getByRole("link", { name: "New discount" }).first().click();
  await main.getByLabel("Code").fill(c.toLowerCase());
  await main.getByLabel("Type").selectOption("Percent");
  await main.getByLabel("Value").fill("15");
  await main.getByLabel("Minimum order").fill("2999");
  await main.getByLabel("Maximum uses").fill("200");
  await main.getByLabel("Starts").fill("2027-01-01");
  await main.getByLabel("Ends").fill("2027-01-07");
  await main.getByRole("button", { name: "Create discount" }).click();
  await expect(page).toHaveURL("/discounts");
  await expect(main.getByRole("status")).toHaveText("Discount created.");
  const row = main.getByRole("row", { name: c });
  await expect(row).toContainText("15% off");
  await expect(row).toContainText("₹2,999");
  await expect(row).toContainText("1 Jan 2027 to 7 Jan 2027");
  await expect(row).toContainText("0 of 200");
  await expect(row).toContainText("Scheduled");

  // the same code in another letter case
  await main.getByRole("link", { name: "New discount" }).first().click();
  await main.getByLabel("Code").fill(c);
  await main.getByLabel("Value").fill("5");
  await main.getByRole("button", { name: "Create discount" }).click();
  await expect(main.getByText("That code is already in use.")).toBeVisible();
});

test("percent_over_100_shows_error", async ({ page }) => {
  const main = page.getByRole("main");
  await loginAs(page, "owner@demo.local");
  await page.goto("/discounts/new");
  await main.getByLabel("Code").fill(code());
  await main.getByLabel("Type").selectOption("Percent");
  await main.getByLabel("Value").fill("101");
  await main.getByRole("button", { name: "Create discount" }).click();
  await expect(main.getByText("A percentage can be at most 100")).toBeVisible();
  await expect(page).toHaveURL("/discounts/new");

  await main.getByLabel("Value").fill("10");
  await main.getByLabel("Starts").fill("2027-02-10");
  await main.getByLabel("Ends").fill("2027-02-01");
  await main.getByRole("button", { name: "Create discount" }).click();
  await expect(main.getByText("End must be after start")).toBeVisible();
});

test("deactivate_discount", async ({ page }) => {
  const c = code();
  await ownerApi("/admin/discounts", { code: c, type: "Fixed", value: 200 });
  const main = page.getByRole("main");
  await loginAs(page, "owner@demo.local");
  await page.goto("/discounts");
  await expect(main.getByRole("row", { name: c })).toContainText("Active");
  await main.getByRole("row", { name: c }).getByRole("link", { name: c }).click();
  await main.getByLabel("Active").uncheck();
  await main.getByRole("button", { name: "Save changes" }).click();
  await expect(page).toHaveURL("/discounts");
  await expect(main.getByRole("row", { name: c })).toContainText("Inactive");
});

test("delete_discount_without_javascript", async ({ browser, baseURL }) => {
  const c = code();
  const d = await ownerApi<{ id: string }>("/admin/discounts", { code: c, type: "Fixed", value: 200 });
  const context = await browser.newContext({ javaScriptEnabled: false, baseURL });
  const page = await context.newPage();
  await loginAs(page, "owner@demo.local");
  await page.goto(`/discounts/${d.id}`);
  await page.getByRole("main").getByRole("button", { name: "Delete discount" }).click();
  await expect(page).toHaveURL(/\/discounts\?saved=discount-deleted/);
  await expect(page.getByRole("main").getByRole("row", { name: c })).toHaveCount(0);
  await context.close();
});

test("staff_cannot_see_discounts_nav", async ({ page }) => {
  const email = await createStaffWith(["products.view"]);
  await loginAs(page, email, "/products");
  await expect(page.getByRole("navigation").getByRole("link", { name: "Discounts" })).toHaveCount(0);
  await page.goto("/discounts");
  await expect(page).toHaveURL("/403");
});

test("view_only_staff_sees_read_only_discounts", async ({ page }) => {
  const d = await ownerApi<{ id: string }>("/admin/discounts", { code: code(), type: "Fixed", value: 200 });
  const email = await createStaffWith(["discounts.view"]);
  const main = page.getByRole("main");
  await loginAs(page, email, "/discounts");
  await expect(main.getByRole("link", { name: "New discount" })).toHaveCount(0);
  await page.goto(`/discounts/${d.id}`);
  await expect(main.getByLabel("Code")).toBeDisabled();
  await expect(main.getByRole("button", { name: "Save changes" })).toHaveCount(0);
  await expect(main.getByRole("button", { name: "Delete discount" })).toHaveCount(0);
});

test("delete_used_discount_without_javascript_shows_in_use", async ({ browser, baseURL }) => {
  const c = code();
  const d = await ownerApi<{ id: string }>("/admin/discounts", { code: c, type: "Fixed", value: 50 });
  const p = await createProduct(uniq("Discounted"), 5, "Active");
  await placeGuestOrder(await firstVariant(p.id), `${uniq("disc")}@example.com`, { discountCode: c });
  const context = await browser.newContext({ javaScriptEnabled: false, baseURL });
  const page = await context.newPage();
  await loginAs(page, "owner@demo.local");
  await page.goto(`/discounts/${d.id}`);
  await page.getByRole("main").getByRole("button", { name: "Delete discount" }).click();
  await expect(page.getByRole("main").getByRole("alert")).toHaveText("This discount has been used. Deactivate it instead.");
  await expect(page).toHaveURL(`/discounts/${d.id}`);
  await context.close();
});

// A date posted by hand (not through the date picker) is a field error, not a crash.
test("bad_date_shows_field_error", async ({ page }) => {
  const main = page.getByRole("main");
  await loginAs(page, "owner@demo.local");
  await page.goto("/discounts/new");
  await page.waitForLoadState("networkidle"); // hydrated: hydration would reset a value typed before it
  await main.getByLabel("Code").fill(code());
  await main.getByLabel("Value").fill("10");
  await main.getByLabel("Ends").evaluate((i: HTMLInputElement) => {
    i.type = "text";
    i.value = "31/12/2026";
  });
  await main.getByRole("button", { name: "Create discount" }).click();
  await expect(main.getByText("Enter a date as year, month and day.")).toBeVisible();
  await expect(main.getByLabel("Ends")).toHaveAttribute("aria-invalid", "true");
});
