import { resolve } from "node:path";
import { expect, type Page } from "@playwright/test";

// The isolated e2e stack (see playwright.config.ts).
export const ROOT = resolve(__dirname, "../..");
export const COMPOSE = ["compose", "-p", "ecom-e2e", "-f", "docker-compose.yml", "-f", "docker-compose.e2e.yml"];
export const API_URL = process.env.API_URL!;
export const API_KEY = process.env.API_KEY!;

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

/** An order placed as a storefront would (the e2e stack's API key, no login, or a customer's `token`); returns its number. */
export async function placeGuestOrder(
  variantId: string,
  email: string,
  o: { qty?: number; paymentMethod?: string; discountCode?: string; token?: string; addressId?: string; stateCode?: string } = {},
) {
  const res = await fetch(`${API_URL}/store/orders`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Api-Key": API_KEY, ...(o.token && { Authorization: `Bearer ${o.token}` }) },
    body: JSON.stringify({
      lines: [{ variantId, qty: o.qty ?? 1 }],
      email,
      ...(o.addressId
        ? { addressId: o.addressId }
        : { address: { fullName: "Guest Buyer", phone: "9820014471", line1: "14 Lake View Road", city: "Bengaluru", stateCode: o.stateCode ?? "29", pincode: "560038" } }),
      paymentMethod: o.paymentMethod ?? "COD",
      discountCode: o.discountCode,
    }),
  });
  if (res.status !== 201) throw new Error(`place order: ${res.status} ${await res.text()}`);
  return (await res.json()) as { number: string; total: number };
}

/** An Active product with one variant of this stock, and a fresh guest order for `qty` of it. */
export async function productAndOrder(stock = 10, qty = 1, paymentMethod = "COD", stateCode?: string) {
  const p = await createProduct(uniq("Ordered"), stock, "Active");
  const variantId = await firstVariant(p.id);
  const order = await placeGuestOrder(variantId, `${uniq("buyer")}@example.com`, { qty, paymentMethod, stateCode });
  return { product: p, variantId, ...order };
}

export const firstVariant = async (productId: string) =>
  (await ownerApi<{ variants: { id: string }[] }>(`/admin/products/${productId}`)).variants[0].id;

/** A freshly registered shopper (not staff), logged in through the store API. */
export async function newCustomer() {
  const email = `${uniq("shopper")}@example.com`;
  const headers = { "Content-Type": "application/json", "X-Api-Key": API_KEY };
  const reg = await fetch(`${API_URL}/auth/register`, { method: "POST", headers, body: JSON.stringify({ email, password: DEMO_PASSWORD }) });
  if (!reg.ok) throw new Error(`register: ${reg.status} ${await reg.text()}`);
  const login = await fetch(`${API_URL}/auth/login`, { method: "POST", headers, body: JSON.stringify({ email, password: DEMO_PASSWORD }) });
  const { accessToken } = await login.json();
  return { email, token: accessToken as string };
}

/** The store API as a signed-in shopper. */
export async function customerApi<T = unknown>(token: string, path: string, body?: unknown): Promise<T> {
  const res = await fetch(`${API_URL}${path}`, {
    method: body === undefined ? "GET" : "POST",
    headers: { "Content-Type": "application/json", "X-Api-Key": API_KEY, Authorization: `Bearer ${token}` },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`${path}: ${res.status} ${await res.text()}`);
  return (await res.json()) as T;
}

/** Status of a store login attempt (401 once blocked). */
export async function loginStatus(email: string) {
  const res = await fetch(`${API_URL}/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Api-Key": API_KEY },
    body: JSON.stringify({ email, password: DEMO_PASSWORD }),
  });
  return res.status;
}

/** Creates a role with the given permissions and a staff member holding only it; returns the email. */
export async function createStaffWith(permissions: string[]) {
  const role = uniq("Role");
  const email = `${uniq("u")}@demo.local`;
  await ownerApi("/admin/roles", { name: role, permissions });
  await ownerApi("/admin/staff", { email, fullName: "Test User", password: DEMO_PASSWORD, roles: [role] });
  return email;
}

// The e2e stack's Mailpit (docker-compose.e2e.yml): every email the e2e API sends lands here.
export const MAILPIT = "http://localhost:18025";

export type Mail = { ID: string; Subject: string; HTML: string; Text: string };

/** The messages sent to `email` (full bodies), newest first. */
export async function mailTo(email: string): Promise<Mail[]> {
  const res = await fetch(`${MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:"${email}"`)}`);
  if (!res.ok) throw new Error(`mailpit search: ${res.status}`);
  const { messages } = (await res.json()) as { messages: { ID: string }[] };
  return Promise.all(messages.map(async (m) => (await (await fetch(`${MAILPIT}/api/v1/message/${m.ID}`)).json()) as Mail));
}

/** Waits until a message to `email` whose subject contains `subject` has arrived, and returns it. */
export async function waitForMail(email: string, subject: string, timeout = 15_000): Promise<Mail> {
  for (const end = Date.now() + timeout; Date.now() < end; await new Promise((r) => setTimeout(r, 300))) {
    const hit = (await mailTo(email)).find((m) => m.Subject.includes(subject));
    if (hit) return hit;
  }
  throw new Error(`no email "${subject}" to ${email} within ${timeout}ms`);
}
