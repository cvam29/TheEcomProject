import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { addToCart, API_KEY, API_URL, cartCount, noJs, storeApi } from "./helpers";

// SF4: accounts. Each test makes its own customer through the API (or the register page), so tests share nothing.
// Orders are of Daily Multivitamin (stock 100), as in checkout.spec.ts.

const only = (project: string) => test.skip(test.info().project.name !== project, `${project} project only`);
const h1 = (page: Page) => page.getByRole("heading", { level: 1 });
const main = (page: Page) => page.locator("main");
const header = (page: Page) => page.getByRole("banner");
const MV = "/products/daily-multivitamin";
const WHEY = "/products/whey-protein-isolate";
const PASSWORD = "Passw0rd!";
const ADDRESS = { fullName: "Asha Test", phone: "9820014471", line1: "14 Lake View Road", city: "Bengaluru", stateCode: "29", pincode: "560038" };
const email = (name: string) => `sf4-${name}-${test.info().project.name}-${Date.now()}@example.com`;

/** A call to the API as a signed-in customer. */
async function asCustomer<T = unknown>(token: string, method: string, path: string, body?: unknown): Promise<T> {
  const res = await fetch(`${API_URL}${path}`, {
    method,
    headers: { "Content-Type": "application/json", "X-Api-Key": API_KEY, Authorization: `Bearer ${token}` },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`${method} ${path}: ${res.status} ${await res.text()}`);
  return (res.status === 204 || res.headers.get("content-length") === "0" ? undefined : await res.json().catch(() => undefined)) as T;
}

const post = (path: string, body: unknown) =>
  fetch(`${API_URL}${path}`, { method: "POST", headers: { "Content-Type": "application/json", "X-Api-Key": API_KEY }, body: JSON.stringify(body) });

/** A new customer registered through the API, and their access token. */
async function newCustomer(name: string) {
  const address = email(name);
  const reg = await post("/auth/register", { email: address, password: PASSWORD });
  if (!reg.ok) throw new Error(`register: ${reg.status} ${await reg.text()}`);
  const { accessToken } = await (await post("/auth/login", { email: address, password: PASSWORD })).json();
  return { email: address, token: accessToken as string };
}

const variantOf = async (slug: string) => (await storeApi<{ variants: { id: string }[] }>(`/store/products/${slug}`)).variants[0].id;

/** One Daily Multivitamin ordered by the customer through the API (to a typed address, cash on delivery); its number. */
async function customerOrder(c: { email: string; token: string }) {
  await asCustomer(c.token, "PUT", `/store/me/cart/lines/${await variantOf("daily-multivitamin")}`, { qty: 1 });
  const { number } = await asCustomer<{ number: string }>(c.token, "POST", "/store/me/cart/checkout", { email: c.email, address: ADDRESS, paymentMethod: "COD" });
  return number;
}

/** Signs in on /login (with `next` when given) and waits until the page has left /login. */
async function signIn(page: Page, address: string, next?: string) {
  await page.goto(next === undefined ? "/login" : `/login?next=${encodeURIComponent(next)}`);
  await page.getByLabel("Email").fill(address);
  await page.getByLabel("Password").fill(PASSWORD);
  await main(page).getByRole("button", { name: "Sign in" }).click();
  await expect(page).not.toHaveURL(/\/login/);
}

const session = async (context: BrowserContext) => (await context.cookies()).find((c) => c.name === "sf_session");
type Session = { accessToken: string; refreshToken: string; expiresAt: number };
const readSession = async (context: BrowserContext): Promise<Session> => JSON.parse(decodeURIComponent((await session(context))!.value));
const writeSession = (context: BrowserContext, s: Session) =>
  context.addCookies([{ name: "sf_session", value: encodeURIComponent(JSON.stringify(s)), url: "http://localhost:3100", httpOnly: true, sameSite: "Lax" }]);

/** Fills the saved-address form. */
async function fillAddress(page: Page, label: string, city = "Bengaluru") {
  await page.getByLabel("Label (Home, Office)").fill(label);
  await page.getByLabel("Full name").fill("Asha Test");
  await page.getByLabel("Mobile number").fill("9820014471");
  await page.getByLabel("Flat, house, street").fill("14 Lake View Road");
  await page.getByLabel("City").fill(city);
  await page.getByLabel("PIN code").fill("560038");
  await page.locator("#f-stateCode").selectOption("29");
}

test("register_signs_the_customer_in", async ({ page, context }) => {
  const address = email("register");
  await page.goto("/register");
  await page.getByLabel("Email").fill(address);
  await page.getByLabel("Password").fill(PASSWORD);
  await main(page).getByRole("button", { name: "Create account" }).click();

  await expect(page).toHaveURL(/\/account$/);
  await expect(h1(page)).toHaveText("Your account");
  await expect(main(page)).toContainText(address);
  await expect(header(page).getByRole("link", { name: "Account" })).toBeVisible();
  const cookie = (await session(context))!;
  expect(cookie.httpOnly).toBe(true);
  expect(cookie.sameSite).toBe("Lax");
  expect(cookie.expires - Date.now() / 1000).toBeGreaterThan(13 * 24 * 3600); // 14 days
});

test("register_weak_password_shows_the_rule_and_keeps_the_email", async ({ page, context }) => {
  const address = email("weak");
  await page.goto("/register");
  await expect(main(page)).toContainText("At least 6 characters, with a capital letter, a number and a symbol");
  await page.getByLabel("Email").fill(address);
  await page.getByLabel("Password").fill("weak");
  await main(page).getByRole("button", { name: "Create account" }).click();

  await expect(page.locator("#f-password-error")).toContainText("Passwords must be at least 6 characters");
  await expect(page.locator("#f-password")).toHaveAttribute("aria-invalid", "true");
  await expect(page.getByLabel("Email")).toHaveValue(address);
  await expect(page.getByLabel("Password")).toHaveValue("");
  await expect(page).toHaveURL(/\/register$/);
  expect(await session(context)).toBeUndefined();
});

test("login_merges_the_guest_cart_into_the_customer_cart", async ({ page, context }) => {
  const c = await newCustomer("merge");
  await asCustomer(c.token, "PUT", `/store/me/cart/lines/${await variantOf("daily-multivitamin")}`, { qty: 2 });
  await addToCart(page, MV);
  await addToCart(page, WHEY);
  await expect(cartCount(page)).toHaveText("2");

  await signIn(page, c.email, "/cart");
  await expect(page).toHaveURL(/\/cart$/);
  await expect(cartCount(page)).toHaveText("4"); // 2 + 1 Daily Multivitamin, 1 Whey
  await expect(page.locator(".line")).toHaveCount(2);
  await expect(page.locator(".line", { hasText: "Daily Multivitamin" }).getByText("3", { exact: true })).toBeVisible();
  expect((await context.cookies()).some((x) => x.name === "sf_cart")).toBe(false);
  const mine = await asCustomer<{ lines: { qty: number }[] }>(c.token, "GET", "/store/me/cart");
  expect(mine.lines.map((l) => l.qty).sort()).toEqual([1, 3]);
});

test("login_wrong_password_says_so_and_keeps_the_email", async ({ page, context }) => {
  const c = await newCustomer("wrong");
  await page.goto("/login");
  await page.getByLabel("Email").fill(c.email);
  await page.getByLabel("Password").fill("Wrong-passw0rd");
  await main(page).getByRole("button", { name: "Sign in" }).click();

  await expect(main(page).getByRole("alert")).toHaveText("That email and password don't match");
  await expect(page.getByLabel("Email")).toHaveValue(c.email);
  await expect(page.getByLabel("Password")).toHaveValue("");
  expect(await session(context)).toBeUndefined();
});

test("login_next_only_follows_same_site_paths", async ({ page, context }) => {
  const c = await newCustomer("next");
  for (const next of ["https://evil.example", "//evil.example", "/\\evil.example", "javascript:alert(1)"]) {
    await context.clearCookies();
    await signIn(page, c.email, next);
    await expect(page, next).toHaveURL(/^http:\/\/localhost:3100\/account$/);
  }
  await context.clearCookies();
  await signIn(page, c.email, "/account/addresses");
  await expect(page).toHaveURL(/\/account\/addresses$/);
});

test("staff_account_cannot_sign_in_to_the_shop", async ({ page, context }) => {
  await page.goto("/login");
  await page.getByLabel("Email").fill("owner@demo.local");
  await page.getByLabel("Password").fill(PASSWORD);
  await main(page).getByRole("button", { name: "Sign in" }).click();

  await expect(main(page).getByRole("alert")).toHaveText("This account can't shop here");
  await expect(page).toHaveURL(/\/login/);
  expect(await session(context)).toBeUndefined();
  await expect(header(page).getByRole("link", { name: "Sign in" })).toBeVisible();
});

test("account_without_a_session_goes_to_login_and_back", async ({ page }) => {
  const c = await newCustomer("back");
  await page.goto("/account/addresses");
  await expect(page).toHaveURL(/\/login\?next=%2Faccount%2Faddresses$/);
  await expect(h1(page)).toHaveText("Sign in");
  await page.getByLabel("Email").fill(c.email);
  await page.getByLabel("Password").fill(PASSWORD);
  await main(page).getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/account\/addresses$/);
  await expect(h1(page)).toHaveText("Your account");

  // The email-link pages (SF5) need no session.
  const fresh = await page.context().browser()!.newContext();
  const guest = await fresh.newPage();
  for (const path of ["/account/confirm?userId=x&code=y", "/account/reset?email=a%40b.c&code=y", "/account/forgot"]) {
    await guest.goto(path);
    expect(new URL(guest.url()).pathname, path).toBe(path.split("?")[0]);
  }
  await fresh.close();
});

test("account_lists_orders_newest_first_and_filters_by_status", async ({ page }) => {
  const c = await newCustomer("list");
  const first = await customerOrder(c);
  const second = await customerOrder(c);
  await asCustomer(c.token, "POST", `/store/me/orders/${first}/cancel`);

  await signIn(page, c.email);
  await expect(page).toHaveURL(/\/account$/);
  const rows = page.locator(".olist a");
  await expect(rows).toHaveCount(2);
  await expect(rows.nth(0)).toContainText(`Order ${second}`);
  await expect(rows.nth(0)).toContainText("Pending");
  await expect(rows.nth(1)).toContainText(`Order ${first}`);
  await expect(rows.nth(1)).toContainText("Cancelled");

  const filters = page.getByRole("navigation", { name: "Filter orders by status" });
  await filters.getByRole("link", { name: "Cancelled" }).click();
  await expect(page).toHaveURL(/\/account\?status=Cancelled$/);
  await expect(filters.getByRole("link", { name: "Cancelled" })).toHaveAttribute("aria-current", "page");
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText(`Order ${first}`);

  await filters.getByRole("link", { name: "Delivered" }).click();
  await expect(rows).toHaveCount(0);
  await expect(main(page)).toContainText("No delivered orders");

  await filters.getByRole("link", { name: "All" }).click();
  await expect(rows).toHaveCount(2);
  await rows.nth(0).click();
  await expect(page).toHaveURL(new RegExp(`/account/orders/${second}$`));
  await expect(h1(page)).toHaveText(`Order ${second}`);
});

test("guest_order_placed_with_the_same_email_is_not_listed", async ({ page }) => {
  const c = await newCustomer("guestsame");
  const res = await post("/store/orders", {
    lines: [{ variantId: await variantOf("daily-multivitamin"), qty: 1 }],
    email: c.email,
    address: ADDRESS,
    paymentMethod: "COD",
  });
  expect(res.status).toBe(201);
  const { number } = await res.json();

  await signIn(page, c.email);
  await expect(main(page)).toContainText("No orders yet");
  await expect(main(page)).not.toContainText(`Order ${number}`);
  expect((await page.goto(`/account/orders/${number}`))?.status()).toBe(404);
});

test("another_customers_order_is_not_found", async ({ page }) => {
  const a = await newCustomer("owner-a");
  const number = await customerOrder(a);
  const b = await newCustomer("other-b");
  await signIn(page, b.email);

  const res = await page.goto(`/account/orders/${number}`);
  expect(res?.status()).toBe(404);
  await expect(h1(page)).toHaveText("We can't find that page");
  for (const file of ["invoice.pdf", "upi-qr.svg"]) expect((await page.request.get(`/account/orders/${number}/${file}`)).status(), file).toBe(404);
  // A number that isn't digits is not found too (it would otherwise reach the customer's order list).
  expect((await page.goto("/account/orders/x1"))?.status()).toBe(404);
});

test("addresses_add_edit_delete_and_make_default", async ({ page }) => {
  const c = await newCustomer("addresses");
  await signIn(page, c.email, "/account/addresses");
  await expect(main(page)).toContainText("No saved addresses yet");

  const panels = page.locator(".addr .panel");
  for (const label of ["Home", "Office"]) {
    await main(page).getByRole("link", { name: "Add an address" }).click();
    await expect(h1(page)).toHaveText("Add an address");
    await fillAddress(page, label);
    await page.getByRole("button", { name: "Save address" }).click();
    await expect(page).toHaveURL(/\/account\/addresses$/);
  }
  await expect(panels).toHaveCount(2);
  await expect(panels.nth(0)).toContainText("Home (default)");
  await expect(panels.nth(1)).toContainText("Office");
  await expect(panels.nth(0).getByRole("button", { name: "Make default" })).toHaveCount(0);

  const office = panels.filter({ hasText: "Office" });
  await office.getByRole("button", { name: "Make default" }).click();
  await expect(panels.nth(0)).toContainText("Office (default)");
  await expect(panels.filter({ hasText: "Home" })).not.toContainText("(default)");

  await panels.filter({ hasText: "Office" }).getByRole("link", { name: "Edit" }).click();
  await expect(h1(page)).toHaveText("Edit address");
  await expect(page.getByLabel("Label (Home, Office)")).toHaveValue("Office");
  await page.getByLabel("City").fill("Mysuru");
  await page.getByLabel("PIN code").fill("12");
  await page.locator("form").last().evaluate((f) => ((f as HTMLFormElement).noValidate = true));
  await page.getByRole("button", { name: "Save address" }).click();
  await expect(page.locator("#f-pincode-error")).toHaveText("Pincode must be 6 digits, not starting with 0");
  await expect(page.getByLabel("City")).toHaveValue("Mysuru");
  await page.getByLabel("PIN code").fill("570001");
  await page.getByRole("button", { name: "Save address" }).click();
  await expect(page).toHaveURL(/\/account\/addresses$/);
  await expect(panels.filter({ hasText: "Office" })).toContainText("Mysuru");

  await panels.filter({ hasText: "Home" }).getByRole("button", { name: "Delete" }).click();
  await expect(panels).toHaveCount(1);
  await expect(panels.first()).toContainText("Office (default)");
  const saved = await asCustomer<{ label: string; city: string; isDefault: boolean }[]>(c.token, "GET", "/store/me/addresses");
  expect(saved.map((a) => [a.label, a.city, a.isDefault])).toEqual([["Office", "Mysuru", true]]);
});

test("checkout_with_a_saved_address", async ({ page }) => {
  const c = await newCustomer("saved");
  await asCustomer(c.token, "POST", "/store/me/addresses", { ...ADDRESS, label: "Home" });
  const office = await asCustomer<{ id: string }>(c.token, "POST", "/store/me/addresses", {
    ...ADDRESS,
    label: "Office",
    line1: "2 MG Road",
    city: "Pune",
    stateCode: "27",
    pincode: "411001",
  });
  await signIn(page, c.email);
  await addToCart(page, MV);
  await page.goto("/checkout");

  await expect(main(page)).toContainText(c.email);
  await expect(page.getByLabel("Full name")).toHaveCount(0); // saved addresses replace the form
  const picks = page.locator('input[name="addressId"]');
  await expect(picks).toHaveCount(2);
  await expect(picks.first()).toBeChecked(); // the default
  await page.locator(`input[name="addressId"][value="${office.id}"]`).check();
  await page.getByRole("button", { name: "Update" }).click();
  await expect(page.locator("main aside")).toContainText(/\(IGST .+\)/); // Maharashtra from Karnataka
  await expect(page.locator(`input[name="addressId"][value="${office.id}"]`)).toBeChecked();

  await page.locator("main aside").getByRole("button", { name: "Place order" }).click();
  await expect(page).toHaveURL(/\/account\/orders\/\d+(\?placed=1)?$/);
  const number = page.url().match(/orders\/(\d+)/)![1];
  const order = await asCustomer<{ shippingAddress: { line1: string; city: string }; email: string }>(c.token, "GET", `/store/me/orders/${number}`);
  expect(order.shippingAddress).toMatchObject({ line1: "2 MG Road", city: "Pune" });
  expect(order.email).toBe(c.email);
  await expect(main(page)).toContainText("2 MG Road");
});

test("customer_checkout_lands_on_the_account_order_page", async ({ page }) => {
  const c = await newCustomer("land");
  await signIn(page, c.email);
  await addToCart(page, MV);
  await page.goto("/checkout");
  // No saved address yet: the form, as for a guest.
  await page.getByLabel("Full name").fill("Asha Test");
  await page.getByLabel("Mobile number").fill("9820014471");
  await page.getByLabel("Flat, house, street").fill("14 Lake View Road");
  await page.getByLabel("City").fill("Bengaluru");
  await page.getByLabel("PIN code").fill("560038");
  await page.locator("#f-stateCode").selectOption("29");
  await page.locator('input[name="paymentMethod"][value="UPI"]').check();
  await page.locator("main aside").getByRole("button", { name: "Place order" }).click();

  await expect(page).toHaveURL(/\/account\/orders\/\d+(\?placed=1)?$/);
  const number = page.url().match(/orders\/(\d+)/)![1];
  await expect(h1(page)).toHaveText("Order placed!");
  await expect(main(page)).toContainText(`Order #${number}`);
  await expect(main(page)).toContainText(`We sent a confirmation email to ${c.email}`);
  await expect(main(page)).not.toContainText("Bookmark this page");
  await expect(page).toHaveURL(new RegExp(`/account/orders/${number}$`)); // placed=1 leaves the address bar
  await expect(cartCount(page)).toHaveText("0");
  const img = page.locator(".qr img");
  await expect(img).toHaveAttribute("src", `/account/orders/${number}/upi-qr.svg`);
  const svg = await page.request.get(`/account/orders/${number}/upi-qr.svg`);
  expect(svg.status()).toBe(200);
  expect(svg.headers()["content-type"]).toContain("image/svg+xml");

  await page.getByText("Cancel this order").click();
  await page.getByRole("button", { name: "Yes, cancel the order" }).click();
  await expect(main(page)).toContainText("This order was cancelled.");
  await expect(page).toHaveURL(new RegExp(`/account/orders/${number}$`));

  await header(page).getByRole("link", { name: "Account" }).click();
  await expect(page.locator(".olist a").first()).toContainText(`Order ${number}`);
});

test("sign_out_clears_the_session_and_the_cart_is_back_after_signing_in_again", async ({ page, context }) => {
  const c = await newCustomer("signout");
  await signIn(page, c.email);
  await addToCart(page, MV);
  await expect(cartCount(page)).toHaveText("1");

  await page.goto("/account");
  await main(page).getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/localhost:3100\/$/);
  await expect(header(page).getByRole("link", { name: "Sign in" })).toBeVisible();
  await expect(cartCount(page)).toHaveText("0");
  expect(await session(context)).toBeUndefined();
  expect((await page.goto("/account"))?.url()).toContain("/login?next=%2Faccount");

  await signIn(page, c.email);
  await expect(cartCount(page)).toHaveText("1");
});

test("access_token_about_to_expire_is_refreshed", async ({ page, context }) => {
  const c = await newCustomer("refresh");
  await signIn(page, c.email);
  const before = await readSession(context);
  expect(before.expiresAt).toBeGreaterThan(Date.now() + 10 * 60_000);

  await writeSession(context, { ...before, expiresAt: Date.now() + 30_000 }); // within the minute
  await page.goto("/account");
  await expect(h1(page)).toHaveText("Your account");
  await expect(main(page)).toContainText(c.email); // the page itself used the new token
  const after = await readSession(context);
  expect(after.accessToken).not.toBe(before.accessToken);
  expect(after.expiresAt).toBeGreaterThan(Date.now() + 10 * 60_000);
});

test("dead_session_is_signed_out_not_an_error", async ({ page, context }) => {
  await writeSession(context, { accessToken: "made-up", refreshToken: "made-up", expiresAt: Date.now() - 60_000 });
  const res = await page.goto("/");
  expect(res?.status()).toBe(200);
  await expect(header(page).getByRole("link", { name: "Sign in" })).toBeVisible();
  expect(await session(context)).toBeUndefined();

  await writeSession(context, { accessToken: "made-up", refreshToken: "made-up", expiresAt: Date.now() - 60_000 });
  await page.goto("/account");
  await expect(page).toHaveURL(/\/login\?next=%2Faccount$/);
  expect(await session(context)).toBeUndefined();

  // A cookie that isn't a session at all is dropped the same way.
  await context.addCookies([{ name: "sf_session", value: "not-json", url: "http://localhost:3100" }]);
  expect((await page.goto("/cart"))?.status()).toBe(200);
  expect(await session(context)).toBeUndefined();
});

test("session_the_api_refuses_before_it_expires_ends_on_the_login_form", async ({ page, context }) => {
  // Not near expiry, so the proxy has no reason to refresh it on /account; the API answers 401.
  await writeSession(context, { accessToken: "made-up", refreshToken: "made-up", expiresAt: Date.now() + 60 * 60_000 });
  const res = await page.goto("/account"); // a redirect loop would throw here
  expect(res?.status()).toBe(200);
  await expect(page).toHaveURL(/\/login\?next=%2Faccount$/);
  await expect(h1(page)).toHaveText("Sign in");
  expect(await session(context)).toBeUndefined();
  await expect(header(page).getByRole("link", { name: "Sign in" })).toBeVisible();

  const c = await newCustomer("refused");
  await page.getByLabel("Email").fill(c.email);
  await page.getByLabel("Password").fill(PASSWORD);
  await main(page).getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/account$/);
  await expect(main(page)).toContainText(c.email);
});

test("refused_access_token_with_a_live_refresh_token_is_renewed", async ({ page, context }) => {
  const c = await newCustomer("renewed");
  await signIn(page, c.email);
  const before = await readSession(context);
  await writeSession(context, { ...before, accessToken: "tampered" }); // expiresAt still an hour off
  await page.goto("/account");
  await expect(page).toHaveURL(/\/account$/);
  await expect(main(page)).toContainText(c.email);
  expect((await readSession(context)).accessToken).not.toBe("tampered");
});

test("garbage_cart_cookie_is_dropped_at_sign_in", async ({ page, context }) => {
  const c = await newCustomer("garbagecart");
  await context.addCookies([{ name: "sf_cart", value: "not-json", url: "http://localhost:3100" }]);
  await signIn(page, c.email);
  expect((await context.cookies()).some((x) => x.name === "sf_cart")).toBe(false);
});

test("accounts_work_with_javascript_off", async ({ browser }) => {
  only("phone");
  const context = await noJs(browser);
  const page = await context.newPage();
  const address = email("nojs");

  await page.goto("/register");
  await page.getByLabel("Email").fill(address);
  await page.getByLabel("Password").fill(PASSWORD);
  await main(page).getByRole("button", { name: "Create account" }).click();
  await expect(page).toHaveURL(/\/account$/);

  await page.goto("/account/addresses/new");
  await fillAddress(page, "Home");
  await page.getByRole("button", { name: "Save address" }).click();
  await expect(page).toHaveURL(/\/account\/addresses$/);
  await expect(page.locator(".addr .panel")).toContainText("Home (default)");

  await addToCart(page, MV);
  await page.goto("/checkout");
  await expect(page.locator('input[name="addressId"]').first()).toBeChecked();
  await page.locator("main aside").getByRole("button", { name: "Place order" }).click();
  await expect(page).toHaveURL(/\/account\/orders\/\d+\?placed=1$/);
  await expect(main(page)).toContainText("We're getting your order ready.");

  await page.goto("/account");
  await expect(page.locator(".olist a")).toHaveCount(1);
  await main(page).getByRole("button", { name: "Sign out" }).click();
  await expect(page.getByRole("banner").getByRole("link", { name: "Sign in" })).toBeVisible();
  await context.close();
});

test("account_redirect_is_a_303_for_a_post_and_a_307_for_a_get", async ({ request }) => {
  const get = await request.get("/account", { maxRedirects: 0 });
  expect(get.status()).toBe(307);
  const post = await request.post("/account", { maxRedirects: 0, data: "x" });
  expect(post.status()).toBe(303);
  expect(post.headers().location).toContain("/login?next=%2Faccount");
});

test("account_page_param_is_clamped_and_headers_are_set", async ({ page }) => {
  const c = await newCustomer("bigpage");
  await page.goto("/login");
  await page.getByLabel("Email").fill(c.email);
  await page.getByLabel("Password").fill(PASSWORD);
  await main(page).getByRole("button", { name: "Sign in" }).click();
  await expect(h1(page)).toHaveText("Your account");
  const res = await page.goto("/account?page=2147483647");
  expect(res?.status()).toBe(200);
  await expect(h1(page)).toHaveText("Your account");
  const h = res!.headers();
  expect(h["x-frame-options"]).toBe("DENY");
  expect(h["content-security-policy"]).toBe("frame-ancestors 'none'");
  expect(h["referrer-policy"]).toBe("same-origin");
  expect(h["x-content-type-options"]).toBe("nosniff");
});
