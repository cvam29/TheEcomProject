import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import { addToCart, cartApi, cartCount, cartRef, noJs, ownerApi, recreateApiWithFreeShippingOver, storeApi } from "./helpers";

// SF2: the guest cart. Each test gets a fresh browser context, so a fresh cart. Runs after browse.spec.ts in each
// project (one worker, phone first); the free-delivery test recreates the API, so it is last and desktop only.

const only = (project: string) => test.skip(test.info().project.name !== project, `${project} project only`);
const h1 = (page: Page) => page.getByRole("heading", { level: 1 });
const WHEY = "/products/whey-protein-isolate";
const line = (page: Page, name: string) => page.locator(".line", { hasText: name });
const aside = (page: Page) => page.locator("main aside");
/** A money figure on the page as a number (₹1,23,456.50 → 123456.5). */
const amount = (text: string | null) => Number((text ?? "").replace(/[^\d.]/g, ""));
const total = (page: Page) => page.locator(".bill .tot").last();

/** The id of a product's first variant, from the store API. */
const variantOf = async (slug: string) => (await storeApi<{ variants: { id: string }[] }>(`/store/products/${slug}`)).variants[0].id;

/** KASRAT10, 10% off, created once per stack through the admin API (spec §7.8). */
async function ensureDiscount() {
  const all = await ownerApi<{ code: string }[]>("/admin/discounts");
  if (!all.some((d) => d.code === "KASRAT10")) await ownerApi("/admin/discounts", { code: "KASRAT10", type: "Percent", value: 10, isActive: true });
}

test("add_to_cart_sets_an_httponly_cart_cookie_and_the_header_count", async ({ page, context }) => {
  await page.goto(WHEY);
  await expect(cartCount(page)).toHaveText("0");
  await page.locator("form.buy").getByRole("button", { name: "Add to cart" }).click();
  await expect(page).toHaveURL(/\/products\/whey-protein-isolate\?Size=1\+kg&Flavour=Chocolate&added=1$/);
  const toast = page.getByRole("status").filter({ hasText: "Added to cart" });
  await expect(toast).toBeVisible();
  await expect(toast.getByRole("link", { name: "View cart" })).toHaveAttribute("href", "/cart");
  await expect(cartCount(page)).toHaveText("1");

  const cookie = (await context.cookies()).find((c) => c.name === "sf_cart")!;
  expect(cookie.httpOnly).toBe(true);
  expect(cookie.sameSite).toBe("Lax");
  expect(cookie.secure).toBe(true); // a production build (next start)
  expect(cookie.expires).toBeGreaterThan(Date.now() / 1000 + 29 * 24 * 3600); // 30 days
  expect(Object.keys(JSON.parse(decodeURIComponent(cookie.value))).sort()).toEqual(["id", "token"]);

  // The notice is in the server HTML; with JavaScript it fades and `added` leaves the URL, so a reload doesn't repeat it.
  const html = await (await page.request.get(`${WHEY}?Size=1+kg&Flavour=Chocolate&added=1`)).text();
  expect(html).toMatch(/class="toast on"[^>]*>[^<]*Added to cart/);
  await expect(toast).toBeHidden({ timeout: 6_000 });
  await expect(page).toHaveURL(/\?Size=1\+kg&Flavour=Chocolate$/);

  // Quantity 2 through the + control, then add again: 1 + 2.
  await page.locator("form.buy").getByRole("link", { name: "One more" }).click();
  await expect(page).toHaveURL(/qty=2/);
  await expect(page.locator("form.buy .qty span")).toHaveText("2");
  await page.locator("form.buy").getByRole("button", { name: "Add to cart" }).click();
  await expect(page).toHaveURL(/\?Size=1\+kg&Flavour=Chocolate&added=1$/);
  await expect(cartCount(page)).toHaveText("3");
});

test("adding_the_same_variant_twice_adds_the_quantities", async ({ page }) => {
  await addToCart(page, WHEY);
  await addToCart(page, WHEY);
  await expect(cartCount(page)).toHaveText("2");
  await page.goto("/cart");
  await expect(page.locator(".line")).toHaveCount(1);
  await expect(line(page, "Whey Protein Isolate").locator(".qty span")).toHaveText("2");
  await expect(line(page, "Whey Protein Isolate")).toContainText("1 kg Chocolate"); // the variant's name
});

test("cart_stepper_changes_quantity_and_zero_removes_the_line", async ({ page }) => {
  await addToCart(page, "/products/daily-multivitamin");
  await page.goto("/cart");
  const vit = line(page, "Daily Multivitamin");
  await expect(vit).toContainText("₹599 each");
  await expect(vit.locator(".ltot")).toHaveText("₹599");
  await expect(vit).toHaveCSS("--c", "#b9bdd0"); // tinted from the line's options (a Pack, no Flavour)

  await vit.getByRole("button", { name: "One more" }).click();
  await expect(vit.locator(".qty span")).toHaveText("2");
  await expect(vit.locator(".ltot")).toHaveText("₹1,198");
  await expect(cartCount(page)).toHaveText("2");

  await vit.getByRole("button", { name: "One fewer" }).click();
  await expect(vit.locator(".qty span")).toHaveText("1");
  await expect(cartCount(page)).toHaveText("1");
  await vit.getByRole("button", { name: "One fewer" }).click();
  await expect(page.locator(".line")).toHaveCount(0);
  await expect(page.getByRole("main")).toContainText("Your cart is empty");
  await expect(cartCount(page)).toHaveText("0");
});

test("cart_discount_applies_and_an_unknown_code_explains_itself", async ({ page }) => {
  await ensureDiscount();
  await addToCart(page, WHEY);
  await page.goto("/cart");
  await expect(line(page, "Whey Protein Isolate")).toHaveCSS("--c", "#6b3f2a"); // Chocolate
  const before = amount(await total(page).textContent());

  const code = aside(page).getByLabel("Discount code");
  await code.fill("NOPE");
  await aside(page).getByRole("button", { name: "Apply" }).click();
  await expect(aside(page).locator(".err")).toHaveText("That code doesn't exist");
  await expect(page.locator(".bill")).not.toContainText("Discount");

  await code.fill("kasrat10");
  await aside(page).getByRole("button", { name: "Apply" }).click();
  await expect(aside(page)).toContainText("KASRAT10 applied");
  await expect(page.locator(".bill")).toContainText("Discount (KASRAT10)");
  await expect(page.locator(".bill")).toContainText("−₹");
  await expect.poll(async () => amount(await total(page).textContent())).toBeLessThan(before);

  await aside(page).getByRole("button", { name: "Remove" }).click();
  await expect(page.locator(".bill")).not.toContainText("Discount");
  await expect(aside(page).getByLabel("Discount code")).toBeVisible();
  await expect.poll(async () => amount(await total(page).textContent())).toBe(before);
});

test("cart_state_shows_igst_for_another_state_and_cgst_sgst_for_the_store_state", async ({ page }) => {
  await addToCart(page, WHEY);
  await page.goto("/cart");
  const state = aside(page).getByLabel("Delivering to");
  const update = aside(page).getByRole("button", { name: "Update" });
  await expect(state).toHaveValue("");
  await expect(aside(page)).not.toContainText("Includes GST");

  await state.selectOption("27"); // Maharashtra: another state than the store's
  await update.click();
  await expect(aside(page)).toContainText(/Includes GST of ₹[\d,]+\.\d\d \(IGST ₹[\d,]+\.\d\d\)/);

  await state.selectOption("29"); // Karnataka: the e2e store's own state
  await update.click();
  await expect(aside(page)).toContainText(/Includes GST of ₹[\d,]+\.\d\d \(CGST ₹[\d,]+\.\d\d and SGST ₹[\d,]+\.\d\d\)/);

  await state.selectOption({ label: "Choose a state to see the GST split" });
  await update.click();
  await expect(aside(page)).not.toContainText("Includes GST");
});

test("cart_out_of_stock_line_shows_the_reason_and_blocks_checkout", async ({ page, context }) => {
  await addToCart(page, WHEY);
  // BCAA Recovery has no stock, so its Add to cart is disabled: put it in the cart straight through the API.
  await cartApi(await cartRef(context), "PUT", `/lines/${await variantOf("bcaa-recovery")}`, { qty: 1 });
  await page.goto("/cart");
  const bcaa = line(page, "BCAA Recovery");
  await expect(bcaa.locator(".err")).toHaveText("Out of stock. Remove it to check out");
  await expect(bcaa.locator(".ltot")).toHaveCount(0);
  await expect(aside(page)).toContainText("Fix the item marked above before you check out");
  await expect(aside(page).getByRole("link", { name: "Check out" })).toHaveCount(0);
  await expect(aside(page).getByRole("button", { name: "Check out" })).toBeDisabled();

  await bcaa.getByRole("button", { name: "Remove" }).click();
  await expect(bcaa).toHaveCount(0);
  await expect(aside(page).getByRole("link", { name: "Check out" })).toHaveAttribute("href", "/checkout");
  await expect(aside(page)).not.toContainText("Fix the item");
});

test("empty_cart_invites_shopping", async ({ page }) => {
  await page.goto("/cart");
  await expect(h1(page)).toHaveText("Your cart");
  await expect(page.getByRole("main")).toContainText("Your cart is empty");
  await expect(page.getByRole("main").getByRole("link", { name: "Shop all supplements" })).toHaveAttribute("href", "/products");
  await expect(page.locator(".bill")).toHaveCount(0);
  await expect(page.getByText("Check out")).toHaveCount(0);
  await expect(cartCount(page)).toHaveText("0");
});

test("garbage_cart_cookie_is_ignored", async ({ page, context, baseURL }) => {
  await context.addCookies([{ name: "sf_cart", value: "not-json", url: baseURL! }]);
  const res = await page.goto("/cart");
  expect(res?.status()).toBe(200);
  await expect(page.getByRole("main")).toContainText("Your cart is empty");
  await expect(cartCount(page)).toHaveText("0");

  await addToCart(page, WHEY);
  await expect(cartCount(page)).toHaveText("1");
  const ref = await cartRef(context); // the cookie is valid JSON again
  expect(typeof ref.id).toBe("string");
  await page.goto("/cart");
  await expect(page.locator(".line")).toHaveCount(1);
});

test("cart_the_api_no_longer_has_is_replaced_on_the_next_add", async ({ page, context, baseURL }) => {
  // (a) A cart the API never had (or forgot): an empty cart, then a new one on the next add.
  const gone = randomUUID();
  await context.addCookies([{ name: "sf_cart", value: encodeURIComponent(JSON.stringify({ id: gone, token: "gone" })), url: baseURL! }]);
  await page.goto("/cart");
  await expect(page.getByRole("main")).toContainText("Your cart is empty");
  await addToCart(page, "/products/daily-multivitamin");
  expect((await cartRef(context)).id).not.toBe(gone);
  await page.goto("/cart");
  await expect(page.locator(".line")).toHaveCount(1);

  // (b) A cart checked out elsewhere (Converted): a change on the open cart page resets it, and the next add starts afresh.
  const converted = await cartRef(context);
  await cartApi(converted, "POST", "/checkout", {
    email: "sf2-e2e@example.com",
    paymentMethod: "COD",
    address: { fullName: "Test Shopper", phone: "9820014471", line1: "14 Lake View Road", city: "Bengaluru", stateCode: "29", pincode: "560038" },
  });
  await line(page, "Daily Multivitamin").getByRole("button", { name: "One more" }).click();
  await expect(page.getByRole("main")).toContainText("Your cart was reset");
  await expect(page.getByRole("main")).toContainText("Your cart is empty");
  await expect(cartCount(page)).toHaveText("0");
  expect((await context.cookies()).some((c) => c.name === "sf_cart")).toBe(false);

  // The same once the cookie still names the Converted cart: it reads as empty, and the next add makes a new cart.
  await context.addCookies([{ name: "sf_cart", value: encodeURIComponent(JSON.stringify(converted)), url: baseURL! }]);
  await page.goto("/cart");
  await expect(page.getByRole("main")).toContainText("Your cart is empty");
  await addToCart(page, WHEY);
  expect((await cartRef(context)).id).not.toBe(converted.id);
  await page.goto("/cart");
  await expect(page.locator(".line")).toHaveCount(1);
  await expect(line(page, "Whey Protein Isolate")).toHaveCount(1);
});

test("cart_works_with_javascript_off", async ({ browser }) => {
  only("phone");
  await ensureDiscount();
  const context = await noJs(browser);
  const page = await context.newPage();
  await page.goto(WHEY);
  await page.locator("form.buy").getByRole("link", { name: "One more" }).click();
  await expect(page).toHaveURL(/qty=2/);
  await page.locator("form.buy").getByRole("button", { name: "Add to cart" }).click();
  await expect(page).toHaveURL(/\?Size=1\+kg&Flavour=Chocolate&added=1$/);
  await expect(page.locator(".toast")).toContainText("Added to cart");
  await expect(cartCount(page)).toHaveText("2");

  await page.goto("/cart");
  const whey = line(page, "Whey Protein Isolate");
  await whey.getByRole("button", { name: "One more" }).click();
  await expect(page).toHaveURL(/\/cart$/);
  await expect(whey.locator(".qty span")).toHaveText("3");

  await aside(page).getByLabel("Discount code").fill("KASRAT10");
  await aside(page).getByRole("button", { name: "Apply" }).click();
  await expect(aside(page)).toContainText("KASRAT10 applied");

  await aside(page).getByLabel("Delivering to").selectOption("27");
  await aside(page).getByRole("button", { name: "Update" }).click();
  await expect(aside(page)).toContainText("Includes GST of");
  await context.close();
});

test("buy_row_sticks_to_the_bottom_on_a_phone", async ({ page }) => {
  only("phone");
  await page.goto(WHEY);
  const buy = page.locator("form.buy");
  await expect(buy).toBeVisible();
  const at = () =>
    buy.evaluate((el) => ({
      bottom: el.getBoundingClientRect().bottom,
      next: el.nextElementSibling!.getBoundingClientRect().top,
      inner: window.innerHeight,
    }));
  const top = await at();
  expect(Math.abs(top.bottom - top.inner)).toBeLessThanOrEqual(1); // stuck to the bottom of the screen
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await expect.poll(async () => (await at()).bottom).toBeLessThan(top.inner - 1);
  const end = await at();
  expect(end.bottom).toBeLessThanOrEqual(end.next); // back in its place, above the delivery terms
});

test("cart_free_delivery_bar_hidden_when_the_store_has_no_threshold", async ({ page }) => {
  // Desktop only and last of the cart tests: it recreates the API, and the storefront caches the settings for up to 60 seconds.
  only("desktop");
  test.setTimeout(300_000);
  await addToCart(page, "/products/daily-multivitamin");
  await page.goto("/cart");
  await expect(aside(page)).toContainText("₹400 more for free delivery");
  const bar = page.getByRole("progressbar", { name: "Progress to free delivery" });
  await expect(bar).toHaveAttribute("aria-valuenow", "599");
  await expect(bar).toHaveAttribute("aria-valuemax", "999");

  await addToCart(page, WHEY);
  await page.goto("/cart");
  await expect(aside(page)).toContainText("You get free delivery");
  await expect(bar).toHaveAttribute("aria-valuenow", "999");

  recreateApiWithFreeShippingOver(0);
  try {
    await expect(async () => {
      await page.goto("/cart");
      await expect(page.locator(".line")).toHaveCount(2);
      await expect(page.getByRole("progressbar")).toHaveCount(0);
      await expect(aside(page)).not.toContainText("more for free delivery");
      await expect(aside(page)).not.toContainText("You get free delivery");
    }).toPass({ timeout: 150_000, intervals: [5_000] });
  } finally {
    recreateApiWithFreeShippingOver(999);
    // The storefront's first calls to the recreated API can fail ("We can't reach the shop"), and checkout.spec runs
    // after this file: add to the cart through the storefront until that works, so the next test starts on a live API.
    await expect(() => addToCart(page, "/products/daily-multivitamin")).toPass({ timeout: 60_000 });
  }
});
