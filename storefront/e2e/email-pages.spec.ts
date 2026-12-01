import { expect, test, type Page } from "@playwright/test";
import { API_KEY, API_URL, linkIn, mailTo, noJs, storeApi, waitForMail } from "./helpers";

// SF5: the pages the API's emails link to (Email__CustomerConfirmUrl, Email__CustomerResetUrl, Store__StorefrontUrl,
// set to this storefront on :3100 by compose.ports.yml) and the help pages. Mail is read from the stack's Mailpit.

const only = (project: string) => test.skip(test.info().project.name !== project, `${project} project only`);
const h1 = (page: Page) => page.getByRole("heading", { level: 1 });
const main = (page: Page) => page.locator("main");
const SITE = "http://localhost:3100";
const PASSWORD = "Passw0rd!";
const NEW_PASSWORD = "N3w-Passw0rd";
const email = (name: string) => `sf5-${name}-${test.info().project.name}-${Date.now()}@example.com`;

const post = (path: string, body: unknown) =>
  fetch(`${API_URL}${path}`, { method: "POST", headers: { "Content-Type": "application/json", "X-Api-Key": API_KEY }, body: JSON.stringify(body) });

/** A customer registered through the API; their Welcome email's confirm link. */
async function newCustomer(name: string) {
  const address = email(name);
  const reg = await post("/auth/register", { email: address, password: PASSWORD });
  if (!reg.ok) throw new Error(`register: ${reg.status} ${await reg.text()}`);
  return { email: address, confirm: linkIn(await waitForMail(address, "Welcome to"), `${SITE}/account/confirm?`) };
}

/** A customer whose address is confirmed (the API only sends reset links to confirmed addresses). */
async function confirmedCustomer(name: string) {
  const c = await newCustomer(name);
  const q = new URL(c.confirm).searchParams;
  const res = await fetch(`${API_URL}/auth/confirmEmail?userId=${q.get("userId")}&code=${q.get("code")}`, { headers: { "X-Api-Key": API_KEY } });
  if (!res.ok) throw new Error(`confirmEmail: ${res.status}`);
  return c.email;
}

/** Asks for a reset link on /account/forgot and waits for the "Check your email" page. */
async function askForReset(page: Page, address: string) {
  await page.goto("/account/forgot");
  await expect(h1(page)).toHaveText("Forgot your password?");
  await page.getByLabel("Email").fill(address);
  await main(page).getByRole("button", { name: "Email me a reset link" }).click();
  await expect(page).toHaveURL(/\/account\/forgot\?sent=1$/);
  await expect(h1(page)).toHaveText("Check your email");
  await expect(main(page)).toContainText("If that address has an account, a reset link is on its way");
}

/** Sets a new password on the reset page the email links to. */
async function resetTo(page: Page, link: string, password: string) {
  await page.goto(link);
  await expect(h1(page)).toHaveText("Choose a new password");
  await page.getByLabel("New password").fill(password);
  await main(page).getByRole("button", { name: "Save password" }).click();
}

const signInResult = async (address: string, password: string) => (await post("/auth/login", { email: address, password })).status;

test("forgot_password_emails_a_link_and_the_new_password_works", async ({ page }) => {
  const address = await confirmedCustomer("forgot");
  await page.goto("/login");
  await main(page).getByRole("link", { name: "Forgot your password?" }).click();
  await askForReset(page, address);

  const link = linkIn(await waitForMail(address, "Reset your"), `${SITE}/account/reset?`);
  expect(new URL(link).searchParams.get("email")).toBe(address);
  await resetTo(page, link, NEW_PASSWORD);

  // Saving signs the customer in with the new password.
  await expect(page).toHaveURL(/\/account$/);
  await expect(h1(page)).toHaveText("Your account");
  await expect(main(page)).toContainText(address);
  expect(await signInResult(address, NEW_PASSWORD)).toBe(200);
  expect(await signInResult(address, PASSWORD)).toBe(401);

  // The link is used up.
  await main(page).getByRole("button", { name: "Sign out" }).click();
  await resetTo(page, link, "An0ther-Passw0rd");
  await expect(main(page).getByRole("alert")).toContainText("This link has expired or was already used");
});

test("forgot_password_for_an_unknown_address_says_the_same_thing", async ({ page }) => {
  const address = email("unknown");
  await askForReset(page, address);
  // The confirm offer is shown for every address too.
  await expect(main(page).getByRole("button", { name: "Send a confirmation link" })).toBeVisible();
  await new Promise((r) => setTimeout(r, 1500));
  expect(await mailTo(address)).toHaveLength(0);
});

test("forgot_password_for_an_unconfirmed_address_offers_a_confirm_link_first", async ({ page }) => {
  // Registering signs in without confirming, and the API only sends reset links to confirmed addresses.
  const { email: address } = await newCustomer("unconfirmed");
  await askForReset(page, address);
  await expect(main(page)).toContainText("If you never confirmed your address, we can't send a reset link yet");
  await new Promise((r) => setTimeout(r, 1500));
  expect((await mailTo(address)).filter((m) => m.Subject.includes("Reset your"))).toHaveLength(0);

  await page.getByLabel("Email").fill(address);
  await main(page).getByRole("button", { name: "Send a confirmation link" }).click();
  await expect(page).toHaveURL(/\/account\/confirm\?sent=1$/);
  await expect(h1(page)).toHaveText("Check your email");
  await page.goto(linkIn(await waitForMail(address, "Confirm your email"), `${SITE}/account/confirm?`));
  await expect(h1(page)).toHaveText("Email confirmed");

  await askForReset(page, address);
  await resetTo(page, linkIn(await waitForMail(address, "Reset your"), `${SITE}/account/reset?`), NEW_PASSWORD);
  await expect(page).toHaveURL(/\/account$/);
});

test("reset_with_a_bad_code_explains_and_offers_a_new_link", async ({ page }) => {
  const address = await confirmedCustomer("badcode");
  await resetTo(page, `/account/reset?email=${encodeURIComponent(address)}&code=not-a-real-code`, NEW_PASSWORD);
  await expect(main(page).getByRole("alert")).toContainText("This link has expired or was already used");
  await main(page).getByRole("alert").getByRole("link", { name: "Get a new link" }).click();
  await expect(page).toHaveURL(/\/account\/forgot$/);
  expect(await signInResult(address, PASSWORD)).toBe(200); // nothing changed

  // A link with its email or code cut off explains straight away.
  await page.goto("/account/reset?email=someone%40example.com");
  await expect(h1(page)).toHaveText("That link didn't work");
  await expect(main(page).getByRole("link", { name: "Get a new link" })).toHaveAttribute("href", "/account/forgot");
});

test("reset_with_a_weak_password_shows_the_rule", async ({ page }) => {
  const address = await confirmedCustomer("weak");
  await askForReset(page, address);
  const link = linkIn(await waitForMail(address, "Reset your"), `${SITE}/account/reset?`);
  await resetTo(page, link, "weak");
  await expect(page.locator("#f-password-error")).toContainText("Passwords must be at least 6 characters");
  await expect(page.getByLabel("New password")).toHaveValue("");
  await resetTo(page, link, NEW_PASSWORD); // the link still works
  await expect(page).toHaveURL(/\/account$/);
});

test("reset_that_cannot_sign_in_says_the_password_changed", async ({ page }) => {
  const address = await confirmedCustomer("locked");
  for (let i = 0; i < 5; i++) await post("/auth/login", { email: address, password: "Wr0ng-password" }); // Identity's lockout
  await askForReset(page, address);
  await resetTo(page, linkIn(await waitForMail(address, "Reset your"), `${SITE}/account/reset?`), NEW_PASSWORD);
  await expect(page).toHaveURL(/\/login\?reset=1$/);
  await expect(main(page)).toContainText("Your password is changed. Sign in with it");
});

test("confirm_link_confirms_the_address", async ({ page, browser }) => {
  const address = email("confirm");
  await page.goto("/register");
  await page.getByLabel("Email").fill(address);
  await page.getByLabel("Password").fill(PASSWORD);
  await main(page).getByRole("button", { name: "Create account" }).click();
  await expect(page).toHaveURL(/\/account$/); // registering still signs in (the API doesn't require a confirmed address)

  const link = linkIn(await waitForMail(address, "Welcome to"), `${SITE}/account/confirm?`);
  await page.goto(link); // signed in
  await expect(h1(page)).toHaveText("Email confirmed");
  await expect(main(page).getByRole("link", { name: "Go to your account" })).toHaveAttribute("href", "/account");

  const { accessToken } = await (await post("/auth/login", { email: address, password: PASSWORD })).json();
  const info = await (await fetch(`${API_URL}/auth/manage/info`, { headers: { "X-Api-Key": API_KEY, Authorization: `Bearer ${accessToken}` } })).json();
  expect(info.isEmailConfirmed).toBe(true);

  // The same link from another browser, signed out.
  const other = await browser.newContext();
  const guest = await other.newPage();
  await guest.goto(link);
  await expect(h1(guest)).toHaveText("Email confirmed");
  await expect(main(guest).getByRole("link", { name: "Sign in" })).toHaveAttribute("href", "/login");
  await other.close();
});

test("confirm_with_a_bad_code_explains", async ({ page }) => {
  const { email: address } = await newCustomer("badconfirm");
  await page.goto("/account/confirm?userId=00000000-0000-0000-0000-000000000000&code=not-a-real-code");
  await expect(h1(page)).toHaveText("That link didn't work");
  await expect(main(page)).toContainText("The link may be old or already used");

  // It offers a new link.
  await page.getByLabel("Email").fill(address);
  await main(page).getByRole("button", { name: "Send a new link" }).click();
  await expect(h1(page)).toHaveText("Check your email");
  await expect.poll(async () => (await mailTo(address)).filter((m) => m.Subject.includes("Confirm your email")).length).toBe(1);

  await page.goto("/account/confirm");
  await expect(h1(page)).toHaveText("That link didn't work");

  // A userId that isn't a GUID (the API would answer 500) is explained the same way.
  const res = await page.goto("/account/confirm?userId=abc&code=x");
  expect(res?.status()).toBe(200);
  await expect(h1(page)).toHaveText("That link didn't work");
});

test("order_email_link_opens_the_guest_order_page", async ({ page }) => {
  const address = email("order");
  const product = await storeApi<{ variants: { id: string }[] }>("/store/products/daily-multivitamin");
  const res = await post("/store/orders", {
    lines: [{ variantId: product.variants[0].id, qty: 1 }],
    email: address,
    address: { fullName: "Asha Test", phone: "9820014471", line1: "14 Lake View Road", city: "Bengaluru", stateCode: "29", pincode: "560038" },
    paymentMethod: "COD",
  });
  expect(res.status).toBe(201);
  const { number } = await res.json();

  const link = linkIn(await waitForMail(address, `#${number} is confirmed`), `${SITE}/orders/`);
  expect(link).toMatch(new RegExp(`^${SITE}/orders/${number}\\?token=[\\w-]+$`));
  await page.goto(link);
  await expect(h1(page)).toHaveText(`Order ${number}`);
  await expect(main(page)).toContainText("Daily Multivitamin");
  await expect(main(page)).not.toContainText("We're getting your order ready."); // that line is only for the moment of placing it
});

const HELP = [
  ["delivery-and-returns", "Delivery and returns"],
  ["contact", "Contact us"],
  ["privacy", "Privacy"],
  ["terms", "Terms"],
];

test("help_pages_render_their_markdown", async ({ page }) => {
  await page.goto("/");
  for (const [slug, title] of HELP) {
    await page.getByRole("contentinfo").getByRole("link", { name: title, exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`/help/${slug}$`));
    await expect(h1(page)).toHaveText(title);
    await expect(page).toHaveTitle(new RegExp(`^${title} \\|`));
    const body = main(page).locator(".prose");
    await expect(body.locator("h2").first()).toBeVisible();
    await expect(body.locator("p").first()).toBeVisible();
    await expect(body).not.toContainText("##");
    await expect(body).not.toContainText("**");
    await expect(body).not.toContainText("](");
  }
  // Lists and links come through as HTML.
  await page.goto("/help/delivery-and-returns");
  await expect(main(page).locator(".prose ul li").first()).toBeVisible();
  await page.goto("/help/contact");
  await expect(main(page).locator(".prose a[href^='mailto:']").first()).toBeVisible();
});

test("unknown_help_page_is_not_found", async ({ page }) => {
  for (const path of ["/help/nope", "/help/..%2Fstore", "/help/Contact"]) {
    const res = await page.goto(path);
    expect(res?.status()).toBe(404);
    await expect(h1(page)).toHaveText("We can't find that page");
  }
});

test("email_pages_work_with_javascript_off", async ({ browser }) => {
  only("phone");
  const context = await noJs(browser);
  const page = await context.newPage();

  // Confirm from the Welcome email.
  const c = await newCustomer("nojs");
  await page.goto(c.confirm);
  await expect(h1(page)).toHaveText("Email confirmed");

  // Forgot, then reset from the email: signed in with the new password.
  await askForReset(page, c.email);
  const link = linkIn(await waitForMail(c.email, "Reset your"), `${SITE}/account/reset?`);
  await resetTo(page, link, "weak");
  await expect(page.locator("#f-password-error")).toContainText("Passwords must be at least 6 characters");
  await resetTo(page, link, NEW_PASSWORD);
  await expect(page).toHaveURL(/\/account$/);
  await expect(main(page)).toContainText(c.email);

  // A bad confirm link, and a new one sent from it.
  await page.goto("/account/confirm?userId=00000000-0000-0000-0000-000000000000&code=bad");
  await expect(h1(page)).toHaveText("That link didn't work");
  await page.getByLabel("Email").fill(c.email);
  await main(page).getByRole("button", { name: "Send a new link" }).click();
  await expect(h1(page)).toHaveText("Check your email");

  // A help page.
  await page.goto("/help/terms");
  await expect(h1(page)).toHaveText("Terms");
  await context.close();
});
