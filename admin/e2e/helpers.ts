import { expect, type Page } from "@playwright/test";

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
const API = "http://localhost:8080";
async function ownerApi(path: string, body: unknown) {
  const login = await fetch(`${API}/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Api-Key": "dev-key" },
    body: JSON.stringify({ email: "owner@demo.local", password: DEMO_PASSWORD }),
  });
  const { accessToken } = await login.json();
  const res = await fetch(`${API}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Api-Key": "dev-key", Authorization: `Bearer ${accessToken}` },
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
