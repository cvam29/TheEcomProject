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
export async function ownerApi<T = unknown>(path: string, body?: unknown, method = body === undefined ? "GET" : "POST"): Promise<T> {
  const login = await fetch(`${API_URL}/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Api-Key": API_KEY },
    body: JSON.stringify({ email: "owner@demo.local", password: DEMO_PASSWORD }),
  });
  const { accessToken } = await login.json();
  const res = await fetch(`${API_URL}${path}`, {
    method,
    headers: { "Content-Type": "application/json", "X-Api-Key": API_KEY, Authorization: `Bearer ${accessToken}` },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`${path}: ${res.status} ${await res.text()}`);
  return (res.status === 204 ? undefined : await res.json()) as T;
}

/** The public store API (as a storefront calls it): returns the status code. */
export async function storeStatus(path: string) {
  return (await fetch(`${API_URL}${path}`, { headers: { "X-Api-Key": API_KEY } })).status;
}

/** A product (Draft unless `status` says Active) of the seeded "Supplement" type (in category Vitamins) with one variant; returns its id and name. */
export async function createProduct(name = uniq("Prod"), stock = 10, status: "Draft" | "Active" = "Draft") {
  const [types, cats] = await Promise.all([
    ownerApi<{ id: string; name: string }[]>("/admin/product-types"),
    ownerApi<{ id: string; slug: string }[]>("/admin/categories"),
  ]);
  const p = await ownerApi<{ id: string; slug: string }>("/admin/products", {
    productTypeId: types.find((t) => t.name === "Supplement")!.id,
    categoryId: cats.find((c) => c.slug === "vitamins")!.id,
    name,
    status,
    hsnCode: "2106",
    gstRate: 18,
    attributes: { brand: "Test brand" },
    variants: [{ sku: uniq("SKU"), name: "Default", price: 499, stock }],
  });
  return { id: p.id, slug: p.slug, name };
}

/** An order placed as a storefront would (the e2e stack's API key, no login); returns its number. */
export async function placeGuestOrder(variantId: string, email: string) {
  const res = await fetch(`${API_URL}/store/orders`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Api-Key": API_KEY },
    body: JSON.stringify({
      lines: [{ variantId, qty: 1 }],
      email,
      address: { fullName: "Guest Buyer", phone: "9820014471", line1: "14 Lake View Road", city: "Bengaluru", stateCode: "29", pincode: "560038" },
      paymentMethod: "COD",
    }),
  });
  if (res.status !== 201) throw new Error(`place order: ${res.status} ${await res.text()}`);
  return (await res.json()) as { number: string; total: number };
}

/** Creates a role with the given permissions and a staff member holding only it; returns the email. */
export async function createStaffWith(permissions: string[]) {
  const role = uniq("Role");
  const email = `${uniq("u")}@demo.local`;
  await ownerApi("/admin/roles", { name: role, permissions });
  await ownerApi("/admin/staff", { email, fullName: "Test User", password: DEMO_PASSWORD, roles: [role] });
  return email;
}
