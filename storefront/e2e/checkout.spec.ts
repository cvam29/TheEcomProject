import { expect, test, type Page } from "@playwright/test";
import { addToCart, cartApi, cartCount, cartRef, createProduct, noJs, ownerApi, storeApi } from "./helpers";

// SF3: guest checkout and the order page. Each test gets a fresh browser context (so a fresh cart) and its own email.
// Orders are of Daily Multivitamin (stock 100), so seeded stock never runs out across both projects.

const only = (project: string) => test.skip(test.info().project.name !== project, `${project} project only`);
const h1 = (page: Page) => page.getByRole("heading", { level: 1 });
const MV = "/products/daily-multivitamin";
const aside = (page: Page) => page.locator("main aside");
const main = (page: Page) => page.locator("main");
const email = (name: string) => `sf3-${name}-${test.info().project.name}-${Date.now()}@example.com`;
/** ₹12,34,567, or with paise when not whole (lib/money.ts's inr). */
const inr = (n: number) =>
  "₹" + new Intl.NumberFormat("en-IN", { minimumFractionDigits: Number.isInteger(n) ? 0 : 2, maximumFractionDigits: 2 }).format(n);
// `placed=1` leaves the address bar once the page has shown "Order placed!" (with JavaScript), so it is optional here.
const ORDER_URL = /\/orders\/(\d+)\?token=([\w-]+)(?:&placed=1)?$/;


type Order = { status: string; total: number; balanceDue: number; upiLink: string | null };
const orderApi = (number: string, token: string) => storeApi<Order>(`/store/orders/${number}?token=${token}`);
const ordersFor = (address: string) => ownerApi<{ total: number }>(`/admin/orders?q=${encodeURIComponent(address)}`);

type Fill = { email: string; method?: string; state?: string; pincode?: string };

/** Fills the guest checkout form (without placing the order). */
async function fill(page: Page, { email, method = "COD", state = "29", pincode = "560038" }: Fill) {
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Full name").fill("Asha Test");
  await page.getByLabel("Mobile number").fill("9820014471");
  await page.getByLabel("Flat, house, street").fill("14 Lake View Road");
  await page.getByLabel("City").fill("Bengaluru");
  await page.getByLabel("PIN code").fill(pincode);
  await page.locator("#f-stateCode").selectOption(state);
  await page.locator(`input[name="paymentMethod"][value="${method}"]`).check();
}

/** Fills the form, presses Place order and waits for the guest order page; its number and token. */
async function fillCheckout(page: Page, opts: Fill) {
  await fill(page, opts);
  await aside(page).getByRole("button", { name: "Place order" }).click();
  await expect(page).toHaveURL(ORDER_URL);
  const [, number, token] = page.url().match(ORDER_URL)!;
  return { number, token };
}

/** A fresh guest order of one Daily Multivitamin, paid by `method`; the page is left on its order page. */
async function placeOrder(page: Page, name: string, method: string) {
  await addToCart(page, MV);
  await page.goto("/checkout");
  return fillCheckout(page, { email: email(name), method });
}

test("guest_checkout_lands_on_the_order_page_with_the_token_in_the_url", async ({ page, context }) => {
  const { number, token } = await placeOrder(page, "land", "UPI");
  await expect(h1(page)).toHaveText("Order placed!"); // a UPI order still to pay; a paid one says "Order confirmed!"
  await expect(main(page)).toContainText("Thanks Asha. We're getting your order ready.");
  await expect(main(page)).toContainText("We sent a confirmation email to sf3-land-"); // the confirmation email (M8.7)
  await expect(main(page)).toContainText(`Order #${number}`);
  await expect(aside(page).getByText("Bookmark this page. Without an account, this link is the only way back to your order.")).toBeVisible();
  // The link to keep never carries placed=1, and with JavaScript it leaves the address bar too.
  await expect(aside(page).getByRole("link", { name: "this page" })).toHaveAttribute("href", `/orders/${number}?token=${token}`);
  await expect(page).toHaveURL((url) => url.pathname === `/orders/${number}` && url.search === `?token=${token}`);
  await expect(main(page)).toContainText("We're getting your order ready.");
  await expect(cartCount(page)).toHaveText("0");

  const cookies = await context.cookies();
  expect(cookies.find((c) => c.name === "sf_cart")).toBeUndefined();
  for (const c of cookies) expect(decodeURIComponent(c.value)).not.toContain(token);

  expect((await orderApi(number, token)).status).toBe("Pending");
  await expect(page.locator(".steps li.done")).toHaveCount(1);
  await expect(page.locator('.steps li[aria-current="step"]')).toHaveText("Placed");
});

test("enter_in_the_checkout_form_places_the_order", async ({ page }) => {
  await addToCart(page, MV);
  await page.goto("/checkout");
  await fill(page, { email: email("enter") });
  await page.getByLabel("PIN code").press("Enter"); // the form's default button is Place order, not Update
  await expect(page).toHaveURL(ORDER_URL);
  await expect(main(page)).toContainText("We're getting your order ready.");
});

test("changing_the_address_state_reprices_the_summary", async ({ page, context }) => {
  await addToCart(page, MV);
  await cartApi(await cartRef(context), "PUT", "/state", { stateCode: "27" });
  await page.goto("/checkout");
  await expect(page.locator("#f-stateCode")).toHaveValue("27");
  await expect(aside(page)).toContainText(/Includes GST of .+ \(IGST .+\)/);

  await page.getByLabel("Full name").fill("Asha Test");
  await page.locator("#f-stateCode").selectOption("29");
  await page.getByRole("button", { name: "Update" }).click();
  await expect(aside(page)).toContainText(/\(CGST .+ and SGST .+\)/);
  await expect(page.getByLabel("Full name")).toHaveValue("Asha Test");
  await expect(page).toHaveURL(/\/checkout$/);
});

test("checkout_field_errors_shown_and_input_kept", async ({ page }) => {
  const address = email("errors");
  await addToCart(page, MV);
  await page.goto("/checkout");
  // Let the browser send what its own checks would stop, so the API's message is what shows.
  await page.locator("form.two").evaluate((f) => ((f as HTMLFormElement).noValidate = true));
  await fill(page, { email: address, pincode: "12" });
  await aside(page).getByRole("button", { name: "Place order" }).click();

  await expect(page.locator("#f-pincode-error")).toHaveText("Pincode must be 6 digits, not starting with 0");
  await expect(page.locator("#f-pincode")).toHaveAttribute("aria-invalid", "true");
  await expect(page.locator("#f-fullName")).toHaveValue("Asha Test");
  await expect(page.locator("#f-line1")).toHaveValue("14 Lake View Road");
  await expect(page).toHaveURL(/\/checkout$/);
  expect((await ordersFor(address)).total).toBe(0);
});

test("checkout_out_of_stock_at_the_last_moment_returns_to_the_cart_with_the_reason", async ({ page, context }) => {
  const { id, slug } = await createProduct("Last Tub", {}, 5);
  await addToCart(page, `/products/${slug}`);
  await page.goto("/checkout");
  await fill(page, { email: email("stock") });

  type Variant = { id: string; sku: string; name: string; options: unknown; price: number; compareAtPrice: number | null; trackInventory: boolean; lowStockThreshold: number; version: number };
  const p = await ownerApi<Record<string, unknown> & { variants: Variant[] }>(`/admin/products/${id}`);
  await ownerApi(
    `/admin/products/${id}`,
    {
      productTypeId: p.productTypeId,
      categoryId: p.categoryId,
      name: p.name,
      slug: p.slug,
      description: p.description,
      status: p.status,
      attributes: p.attributes,
      images: p.images,
      hsnCode: p.hsnCode,
      gstRate: p.gstRate,
      collectionIds: p.collectionIds,
      variants: p.variants.map((v) => ({
        id: v.id,
        sku: v.sku,
        name: v.name,
        options: v.options,
        price: v.price,
        compareAtPrice: v.compareAtPrice,
        stock: 0,
        trackInventory: v.trackInventory,
        lowStockThreshold: v.lowStockThreshold,
        version: v.version,
      })),
    },
    "PUT",
  );

  await aside(page).getByRole("button", { name: "Place order" }).click();
  await expect(page).toHaveURL(/\/cart\?checkout=out_of_stock$/);
  await expect(main(page)).toContainText("Something sold out while you were checking out");
  await expect(page.locator(".line", { hasText: "Last Tub" })).toContainText("Out of stock. Remove it to check out");
  expect((await context.cookies()).some((c) => c.name === "sf_cart")).toBe(true);
});

test("checkout_twice_one_order_and_a_plain_message", async ({ page, context }) => {
  const address = email("twice");
  await addToCart(page, MV);
  await page.goto("/checkout");
  const saved = (await context.cookies()).find((c) => c.name === "sf_cart")!;
  // The same form open in two more tabs, as a second tab, a page kept from before, or a double click leave it.
  const tabs = [await context.newPage(), await context.newPage()];
  for (const t of tabs) {
    await t.goto("/checkout");
    await fill(t, { email: address });
  }
  await fillCheckout(page, { email: address });

  // Back from the order page: the cart is gone, so it is the cart page, empty. No error page, nothing placed.
  await page.goBack();
  await expect(page).toHaveURL(/\/cart$/);
  await expect(main(page)).toContainText("Your cart is empty");

  // Place order again from a form still on screen: without the cookie, then with the old one (the second press of a
  // double click still carries it, so the API answers cart_closed and the cookie is dropped).
  const again = async (t: Page) => {
    await aside(t).getByRole("button", { name: "Place order" }).click();
    await expect(t).toHaveURL(/\/cart\?checkout=cart_closed$/);
    await expect(main(t)).toContainText("This cart was already checked out");
  };
  await again(tabs[0]);
  await context.addCookies([saved]);
  await again(tabs[1]);
  expect((await context.cookies()).some((c) => c.name === "sf_cart")).toBe(false);
  expect((await ordersFor(address)).total).toBe(1);
});

test("place_order_button_says_placing_order_while_it_sends", async ({ page }) => {
  await addToCart(page, MV);
  await page.goto("/checkout");
  await fill(page, { email: email("pending") });
  await page.route("**/checkout", async (route) => {
    if (route.request().method() === "POST") await new Promise((r) => setTimeout(r, 1500));
    await route.continue();
  });
  await aside(page).locator("button", { hasText: "Place order" }).click();
  const button = aside(page).locator("button.block");
  await expect(button).toHaveText("Placing order…");
  await expect(button).toBeDisabled();
  await expect(page).toHaveURL(ORDER_URL);
});

test("order_page_upi_shows_the_qr_and_the_pay_link_for_the_balance", async ({ page }) => {
  const { number, token } = await placeOrder(page, "upi", "UPI");
  const order = await orderApi(number, token);
  await expect(page.getByRole("heading", { name: `Pay ${inr(order.total)} by UPI` })).toBeVisible();
  const img = page.locator(".qr img");
  await expect(img).toHaveAttribute("src", `/orders/${number}/upi-qr.svg?token=${token}`);
  const svg = await page.request.get((await img.getAttribute("src"))!);
  expect(svg.status()).toBe(200);
  expect(svg.headers()["content-type"]).toContain("image/svg+xml");
  await expect(page.getByRole("link", { name: `Pay ${inr(order.total)} in a UPI app` })).toHaveAttribute("href", order.upiLink!);

  await ownerApi(`/admin/orders/${number}/payments`, { method: "UPI", amount: 100, result: "Successful" });
  await page.reload();
  const left = order.total - 100;
  await expect(page.getByRole("heading", { name: `Pay ${inr(left)} by UPI` })).toBeVisible();
  expect(await page.getByRole("link", { name: /^Pay ₹.+ in a UPI app$/ }).getAttribute("href")).toContain(`am=${left.toFixed(2)}`);
});

test("order_page_bank_transfer_shows_the_account_details", async ({ page }) => {
  const { number } = await placeOrder(page, "bank", "BankTransfer");
  const heading = page.getByRole("heading", { name: /^Pay ₹.+ by bank transfer$/ });
  await expect(heading).toBeVisible();
  const panel = page.locator(".panel", { has: heading });
  await expect(panel).toContainText("Demo Store Private Limited");
  await expect(panel).toContainText("Account 5020 0012 3456 78, IFSC HDFC0000123");
  await expect(panel).toContainText(`Use “Order ${number}” as the reference`);
  await expect(page.locator(".qr")).toHaveCount(0);
});

test("order_page_cash_on_delivery_shows_the_amount_due", async ({ page }) => {
  const { number, token } = await placeOrder(page, "cod", "COD");
  const { total } = await orderApi(number, token);
  await expect(page.getByRole("heading", { name: `Pay ${inr(total)} on delivery` })).toBeVisible();
  await expect(main(page)).toContainText("Keep the cash ready for the courier");
  await expect(page.locator(".qr")).toHaveCount(0);
  await expect(main(page)).not.toContainText("IFSC");
});

test("card_payment_is_charged_at_checkout_then_the_order_is_placed_paid", async ({ page }) => {
  await addToCart(page, MV);
  await page.goto("/checkout");
  const address = email("online");
  await fill(page, { email: address, method: "COD" });
  await expect(page.getByLabel("Card number")).toBeHidden(); // card fields only for Card
  await page.locator('input[name="paymentMethod"][value="Online"]').check();
  await expect(page.getByLabel("Card number")).toHaveValue("4242 4242 4242 4242"); // the test card is filled in
  await expect(page.getByLabel("Expiry (MM/YY)")).not.toBeEmpty();
  await expect(page.getByLabel("Security code")).not.toBeEmpty();
  await expect(page.getByLabel("Name on card")).not.toBeEmpty();

  await page.getByLabel("Card number").fill("4000 0000 0000 0002"); // the decline card
  await aside(page).getByRole("button", { name: "Place order" }).click();
  await expect(aside(page)).toContainText("Your card was declined. Try another card");
  await expect(page).toHaveURL(/\/checkout$/);
  expect((await ordersFor(address)).total).toBe(0); // no order without a payment

  await page.getByLabel("Card number").fill("4242 4242 4242 4242");
  await aside(page).getByRole("button", { name: "Place order" }).click();
  await expect(page).toHaveURL(ORDER_URL);
  const [, number, token] = page.url().match(ORDER_URL)!;
  const order = await orderApi(number, token);
  expect([order.status, order.balanceDue]).toEqual(["Pending", 0]);
  await expect(h1(page)).toHaveText("Order confirmed!");
  await expect(main(page)).toContainText(`Order #${number}`);
  await expect(main(page)).toContainText(`Paid. ${inr(order.total)} received by Card (test payment).`);
  await expect(cartCount(page)).toHaveText("0");
});

test("order_page_wrong_token_is_not_found", async ({ page }) => {
  const { number, token } = await placeOrder(page, "token", "COD");
  for (const path of [`/orders/${number}?token=wrong`, `/orders/${number}`, `/orders/999999?token=${token}`, `/orders/x${number}?token=${token}`]) {
    const res = await page.goto(path);
    expect(res?.status(), path).toBe(404);
    await expect(h1(page)).toHaveText("We can't find that page");
  }
  // An order number that isn't all digits is not found without asking the API (lib/orders.ts orderPath).
  for (const n of [`x${number}`, `${number}.`, "~"])
    for (const suffix of ["/upi-qr.svg", "/invoice.pdf"])
      expect((await page.request.get(`/orders/${encodeURIComponent(n)}${suffix}?token=${token}`)).status(), `${n}${suffix}`).toBe(404);
});

test("guest_can_cancel_a_pending_unpaid_order", async ({ page }) => {
  const { number, token } = await placeOrder(page, "cancel", "COD");
  await page.getByText("Cancel this order").click();
  await page.getByRole("button", { name: "Yes, cancel the order" }).click();
  await expect(main(page)).toContainText("This order was cancelled.");
  await expect(main(page)).toContainText("Nothing is owed on it.");
  await expect(page.locator(".steps")).toHaveCount(0);
  await expect(page.getByText("Cancel this order")).toHaveCount(0);
  expect((await orderApi(number, token)).status).toBe("Cancelled");
});

test("cancel_is_gone_once_a_payment_is_recorded", async ({ page }) => {
  const { number, token } = await placeOrder(page, "held", "COD");
  const { total } = await orderApi(number, token);
  await page.getByText("Cancel this order").click();
  await ownerApi(`/admin/orders/${number}/payments`, { method: "COD", amount: 100, result: "Successful" });
  await page.getByRole("button", { name: "Yes, cancel the order" }).click();
  await expect(main(page).getByRole("alert")).toHaveText(
    "A payment is recorded on this order. Write to help@demostore.example to cancel it and get a refund",
  );

  await page.reload();
  await expect(page.getByText("Cancel this order")).toHaveCount(0);
  await expect(main(page)).toContainText("already paid, so write to");
  await expect(main(page).getByRole("link", { name: "help@demostore.example" })).toHaveAttribute("href", "mailto:help@demostore.example");

  await ownerApi(`/admin/orders/${number}/payments`, { method: "COD", amount: total - 100, result: "Successful" });
  await page.reload();
  await expect(main(page).getByText("Paid.")).toBeVisible();
  await expect(page.getByRole("heading", { name: /^Pay ₹/ })).toHaveCount(0);
});

test("invoice_link_appears_after_shipping_and_the_pdf_downloads_through_the_storefront", async ({ page }) => {
  const { number, token } = await placeOrder(page, "invoice", "COD");
  await expect(page.getByRole("heading", { name: "Tax invoice" })).toHaveCount(0);
  await ownerApi(`/admin/orders/${number}/status`, { status: "Confirmed" }, "PATCH");
  await ownerApi(`/admin/orders/${number}/status`, { status: "Shipped" }, "PATCH");

  await page.reload();
  await expect(page.getByRole("heading", { name: "Tax invoice" })).toBeVisible();
  await expect(main(page)).toContainText(/Invoice \S+, dated \d{1,2} \w{3} \d{4}/);
  const link = page.getByRole("link", { name: "Download invoice (PDF)" });
  await expect(link).toHaveAttribute("href", `/orders/${number}/invoice.pdf?token=${token}`);
  const pdf = await page.request.get((await link.getAttribute("href"))!);
  expect(pdf.status()).toBe(200);
  expect(pdf.headers()["content-type"]).toContain("application/pdf");
  expect(pdf.headers()["content-disposition"]).toContain("attachment");
  expect((await pdf.body()).subarray(0, 4).toString("latin1")).toBe("%PDF");
  expect((await page.request.get(`/orders/${number}/invoice.pdf`)).status()).toBe(404);

  await expect(page.locator(".steps li.done")).toHaveCount(3);
  await expect(page.locator('.steps li[aria-current="step"]')).toHaveText("Shipped");
});

test("upi_qr_route_is_404_without_the_token", async ({ page, browser }) => {
  const upi = await placeOrder(page, "qr", "UPI");
  const qr = (n: string, q = "") => page.request.get(`/orders/${n}/upi-qr.svg${q}`);
  expect((await qr(upi.number)).status()).toBe(404);
  expect((await qr(upi.number, "?token=wrong")).status()).toBe(404);
  const ok = await qr(upi.number, `?token=${upi.token}`);
  expect(ok.status()).toBe(200);
  expect(ok.headers()["content-type"]).toContain("image/svg+xml");

  const other = await browser.newContext();
  const cod = await placeOrder(await other.newPage(), "qr-cod", "COD");
  await other.close();
  expect((await qr(cod.number, `?token=${cod.token}`)).status()).toBe(404);
});

test("checkout_works_with_javascript_off", async ({ browser }) => {
  only("phone");
  const context = await noJs(browser);
  const page = await context.newPage();
  await addToCart(page, MV);
  await page.goto("/cart");
  await aside(page).getByRole("link", { name: "Check out" }).click();
  await expect(page).toHaveURL(/\/checkout$/);

  await fill(page, { email: email("nojs"), state: "27", method: "UPI" });
  await page.getByRole("button", { name: "Update" }).click();
  await expect(page).toHaveURL(/\/checkout$/);
  await expect(page.getByLabel("Full name")).toHaveValue("Asha Test");
  await expect(page.getByLabel("PIN code")).toHaveValue("560038");
  await expect(page.locator("#f-stateCode")).toHaveValue("27");
  await expect(aside(page)).toContainText(/\(IGST .+\)/);

  await page.locator('input[name="paymentMethod"][value="UPI"]').check();
  await page.getByLabel("PIN code").press("Enter"); // Enter places the order without JavaScript too
  await expect(page).toHaveURL(ORDER_URL);
  await expect(main(page)).toContainText("We're getting your order ready.");
  await expect(page.locator(".qr img")).toBeVisible();

  await page.getByText("Cancel this order").click();
  await page.getByRole("button", { name: "Yes, cancel the order" }).click();
  await expect(main(page)).toContainText("This order was cancelled.");
  await context.close();
});

test("refused_cancel_is_shown_without_javascript", async ({ page, browser }) => {
  only("phone");
  const { number, token } = await placeOrder(page, "refused", "COD");
  const context = await noJs(browser);
  const nojs = await context.newPage();
  await nojs.goto(`/orders/${number}?token=${token}`);
  // The cancel post carries a wrong token, so it is refused while the order stays cancellable (as a concurrency refusal does).
  await nojs.route(`**/orders/${number}**`, (route) =>
    route.request().method() === "POST" ? route.continue({ postData: route.request().postData()!.replaceAll(token, "wrong") }) : route.continue(),
  );
  await nojs.getByText("Cancel this order").click();
  await nojs.getByRole("button", { name: "Yes, cancel the order" }).click();
  await expect(nojs.locator("details[open]").getByRole("alert")).toBeVisible();
  expect((await orderApi(number, token)).status).toBe("Pending");
  await context.close();
});
