import { resolve } from "node:path";
import { expect, type Page } from "@playwright/test";

// The isolated e2e stack (see playwright.config.ts).
export const ROOT = resolve(__dirname, "../..");
export const COMPOSE = ["compose", "-p", "ecom-e2e", "-f", "docker-compose.yml", "-f", "docker-compose.e2e.yml"];
export const API_URL = process.env.API_URL!;
const API_KEY = process.env.API_KEY!;

export const uniq = (prefix: string) => `${prefix}-${Date.now()}-${Math.floor(Math.random() * 1e4)}`;

export const DEMO_PASSWORD = "Passw0rd!";

// Next keeps visited routes mounted but hidden (React Activity), so scope locators to the visible <main>.
// After login the user lands on their first accessible nav item ("/" when they can see the Dashboard).
export async function loginAs(page: Page, email: string, landing = "/") {
  await page.goto("/login");
  await page.getByRole("main").getByLabel("Email").fill(email);
  await page.getByRole("main").getByLabel("Password").fill(DEMO_PASSWORD);
  await page.getByRole("main").getByRole("button", { name: "Log in" }).click();
  await expect(page).toHaveURL(landing);
}

// Direct API setup (owner token) for tests that only need data, not the UI flow.
async function ownerApi(path: string, body: unknown) {
  const login = await fetch(`${API_URL}/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Api-Key": API_KEY },
    body: JSON.stringify({ email: "owner@demo.local", password: DEMO_PASSWORD }),
  });
  const { accessToken } = await login.json();
  const res = await fetch(`${API_URL}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Api-Key": API_KEY, Authorization: `Bearer ${accessToken}` },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`${path}: ${res.status} ${await res.text()}`);
}

/** Creates a role with the given permissions and a staff member holding only it; returns the email. */
export async function createStaffWith(permissions: string[]) {
  const role = uniq("Role");
  const email = `${uniq("u")}@demo.local`;
  await ownerApi("/admin/roles", { name: role, permissions });
  await ownerApi("/admin/staff", { email, fullName: "Test User", password: DEMO_PASSWORD, roles: [role] });
  return email;
}
