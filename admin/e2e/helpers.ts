import { expect, type Page } from "@playwright/test";

export const uniq = (prefix: string) => `${prefix}-${Date.now()}-${Math.floor(Math.random() * 1e4)}`;

export const DEMO_PASSWORD = "Passw0rd!";

// Next keeps visited routes mounted but hidden (React Activity), so scope locators to the visible <main>.
export async function loginAs(page: Page, email: string, password = DEMO_PASSWORD) {
  await page.goto("/login");
  await page.getByRole("main").getByLabel("Email").fill(email);
  await page.getByRole("main").getByLabel("Password").fill(password);
  await page.getByRole("main").getByRole("button", { name: "Log in" }).click();
  await expect(page).toHaveURL("/");
}
