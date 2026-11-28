import { test, expect } from "@playwright/test";
import { loginAs } from "./helpers";

test("login_redirects_to_dashboard", async ({ page }) => {
  await loginAs(page, "owner@demo.local");
  await expect(page.getByRole("heading", { name: "Dashboard" })).toBeVisible();
  await expect(page.getByText("owner@demo.local")).toBeVisible();
});

test("wrong_password_shows_error", async ({ page }) => {
  await page.goto("/login");
  await page.getByRole("main").getByLabel("Email").fill("owner@demo.local");
  await page.getByRole("main").getByLabel("Password").fill("wrong-password");
  await page.getByRole("main").getByRole("button", { name: "Log in" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Invalid email or password" })).toBeVisible();
  await expect(page).toHaveURL("/login");
});

test("customer_cannot_log_in_to_admin", async ({ page }) => {
  await page.goto("/login");
  await page.getByRole("main").getByLabel("Email").fill("customer@demo.local");
  await page.getByRole("main").getByLabel("Password").fill("Passw0rd!");
  await page.getByRole("main").getByRole("button", { name: "Log in" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "This account has no admin access" })).toBeVisible();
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
