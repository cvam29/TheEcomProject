import { test, expect } from "@playwright/test";
import { createStaffWith, DEMO_PASSWORD, loginAs } from "./helpers";

async function submitLogin(page: import("@playwright/test").Page, email: string, password: string) {
  await page.goto("/login");
  await page.getByRole("main").getByLabel("Email").fill(email);
  await page.getByRole("main").getByLabel("Password").fill(password);
  await page.getByRole("main").getByRole("button", { name: "Log in" }).click();
}

test("login_redirects_to_dashboard", async ({ page }) => {
  await loginAs(page, "owner@demo.local");
  await expect(page.getByRole("heading", { name: "Dashboard" })).toBeVisible();
  await expect(page.getByText("owner@demo.local").filter({ visible: true })).toBeVisible(); // the mobile menu has a hidden copy
});

test("login_page_shows_store_name", async ({ page }) => {
  await page.goto("/login");
  await expect(page.getByRole("heading", { name: "Log in to Demo Store" })).toBeVisible();
  await expect(page).toHaveTitle("Log in to Demo Store admin");
  await expect(page.getByText("Accepts cash on delivery, bank transfer, and UPI.")).toBeVisible(); // the e2e store (ApiFactory.Defaults)
});

test("wrong_password_shows_error", async ({ page }) => {
  // Its own account: while a failed attempt is being saved, a correct login for the same account can be refused,
  // and other tests log in as the owner in parallel.
  const email = await createStaffWith([]);
  await submitLogin(page, email, "wrong-password");
  await expect(page.getByRole("alert").filter({ hasText: "Email or password is incorrect." })).toBeVisible();
  await expect(page).toHaveURL("/login");
  const main = page.getByRole("main");
  await expect(main.getByLabel("Email")).toHaveValue(email);
  for (const field of [main.getByLabel("Email"), main.getByLabel("Password")]) {
    await expect(field).toHaveAttribute("aria-invalid", "true");
    await expect(field).toHaveAttribute("aria-describedby", "login-error");
  }
});

test("customer_account_sees_no_admin_access_message", async ({ page }) => {
  await submitLogin(page, "customer@demo.local", DEMO_PASSWORD);
  await expect(
    page.getByRole("alert").filter({
      hasText: "This account doesn't have admin access. Ask the store owner to add you as staff.",
    }),
  ).toBeVisible();
});

test("password_toggle_shows_and_hides", async ({ page }) => {
  await page.goto("/login");
  const main = page.getByRole("main");
  const password = main.getByLabel("Password");
  await password.fill("secret");
  await expect(password).toHaveAttribute("type", "password");
  await main.getByRole("button", { name: "Show" }).click();
  await expect(password).toHaveAttribute("type", "text");
  await expect(main.getByRole("button", { name: "Hide" })).toHaveAttribute("aria-pressed", "true");
  await main.getByRole("button", { name: "Hide" }).click();
  await expect(password).toHaveAttribute("type", "password");
  await expect(main.getByRole("button", { name: "Show" })).toHaveAttribute("aria-pressed", "false");
});

test.describe("without JavaScript", () => {
  test.use({ javaScriptEnabled: false });

  test("login_works_without_javascript", async ({ page }) => {
    const requests: { method: string; url: string }[] = [];
    page.on("request", (r) => requests.push({ method: r.method(), url: r.url() }));
    await page.goto("/login");
    await expect(page.getByRole("heading", { name: "Log in to Demo Store" })).toBeVisible(); // server-rendered, no JS
    await submitLogin(page, "owner@demo.local", DEMO_PASSWORD);
    await expect(page).toHaveURL("/");
    expect(requests.some((r) => r.url.includes("password="))).toBe(false);
    expect(requests).toContainEqual(expect.objectContaining({ method: "POST", url: expect.stringContaining("/login") }));
    expect((await page.context().cookies()).some((c) => c.name === "admin_session")).toBe(true);
  });
});

test("logged_out_user_redirected_to_login", async ({ page }) => {
  await page.goto("/staff");
  await expect(page).toHaveURL("/login");
});

test("logout_clears_session", async ({ page }) => {
  await loginAs(page, "owner@demo.local");
  await page.getByRole("button", { name: "Log out" }).click();
  await expect(page).toHaveURL("/login");
  expect((await page.context().cookies()).find((c) => c.name === "admin_session")).toBeUndefined();
  await page.goto("/staff");
  await expect(page).toHaveURL("/login");
});
