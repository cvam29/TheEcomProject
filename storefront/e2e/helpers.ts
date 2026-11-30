import { execFileSync } from "node:child_process";
import { resolve } from "node:path";
import { expect, test, type Browser, type BrowserContext, type Page } from "@playwright/test";

// The storefront's isolated e2e stack (see playwright.config.ts and compose.ports.yml). Never ecom-e2e or the dev stack.
export const ROOT = resolve(__dirname, "../..");
export const COMPOSE = ["compose", "-p", "ecom-sf-e2e", "-f", "docker-compose.yml", "-f", "docker-compose.e2e.yml", "-f", "storefront/e2e/compose.ports.yml"];
export const API_URL = process.env.API_URL!;
export const API_KEY = process.env.API_KEY!;

/** The store API as the storefront calls it (key only). */
export async function storeApi<T = unknown>(path: string): Promise<T> {
  const res = await fetch(`${API_URL}${path}`, { headers: { "X-Api-Key": API_KEY } });
  if (!res.ok) throw new Error(`${path}: ${res.status} ${await res.text()}`);
  return (await res.json()) as T;
}

/** The admin API as the seeded Owner (Seed__DemoUsers), for test set-up. */
export async function ownerApi<T = unknown>(path: string, body?: unknown, method = body === undefined ? "GET" : "POST"): Promise<T> {
  const login = await fetch(`${API_URL}/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Api-Key": API_KEY },
    body: JSON.stringify({ email: "owner@demo.local", password: "Passw0rd!" }),
  });
  if (!login.ok) throw new Error(`owner login: ${login.status} ${await login.text()}`);
  const { accessToken } = await login.json();
  const res = await fetch(`${API_URL}${path}`, {
    method,
    headers: { "Content-Type": "application/json", "X-Api-Key": API_KEY, Authorization: `Bearer ${accessToken}` },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`${path}: ${res.status} ${await res.text()}`);
  return (res.status === 204 ? undefined : await res.json()) as T;
}

type Node = { id: string; slug: string; children: Node[] };
/**
 * An Active Supplement in Vitamins at ₹999 with a unique slug and `stock` units, made through the admin API (no goal, so
 * filtered counts hold). Used by browse.spec.ts and checkout.spec.ts.
 */
export async function createProduct(name: string, attributes: Record<string, unknown> = {}, stock = 10) {
  const stamp = `${test.info().project.name}-${Date.now()}`;
  const type = (await ownerApi<{ id: string; name: string }[]>("/admin/product-types")).find((t) => t.name === "Supplement")!;
  const vitamins = (await ownerApi<Node[]>("/admin/categories")).flatMap((c) => [c, ...c.children]).find((c) => c.slug === "vitamins")!;
  const slug = `${name.toLowerCase().replace(/\W+/g, "-")}-${stamp}`;
  const { id } = await ownerApi<{ id: string }>("/admin/products", {
    productTypeId: type.id,
    categoryId: vitamins.id,
    name,
    slug,
    description: "<p>Made by the storefront e2e tests.</p>",
    status: "Active",
    attributes,
    images: [],
    hsnCode: "2106",
    gstRate: 18,
    variants: [{ sku: `E2E-${stamp}`, options: { Flavour: "Plain" }, price: 999, stock }],
  });
  return { id, slug };
}

/** A context with JavaScript off, at phone width unless told otherwise. */
export const noJs = (browser: Browser, viewport = { width: 390, height: 844 }) => browser.newContext({ javaScriptEnabled: false, viewport });

/** The header's cart count. */
export const cartCount = (page: Page) => page.getByRole("banner").locator(".count");

/** Opens a product page and presses Add to cart; resolves once the page is back with the "Added to cart" notice. */
export async function addToCart(page: Page, path: string) {
  await page.goto(path);
  await page.locator("form.buy").getByRole("button", { name: "Add to cart" }).click();
  await expect(page).toHaveURL(/[?&]added=1$/);
}

/** The guest cart's {id, token} from the httpOnly sf_cart cookie. */
export async function cartRef(context: BrowserContext): Promise<{ id: string; token: string }> {
  const cookie = (await context.cookies()).find((c) => c.name === "sf_cart");
  if (!cookie) throw new Error("no sf_cart cookie");
  return JSON.parse(decodeURIComponent(cookie.value));
}

/** A guest cart call straight to the API (as the storefront would make it), for set-up. */
export async function cartApi(ref: { id: string; token: string }, method: string, path: string, body?: unknown) {
  const res = await fetch(`${API_URL}/store/carts/${ref.id}${path}`, {
    method,
    headers: { "Content-Type": "application/json", "X-Api-Key": API_KEY, "X-Cart-Token": ref.token },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`${method} ${path}: ${res.status} ${await res.text()}`);
  return res.json();
}

/**
 * Recreates the e2e API with another free-delivery threshold (compose.ports.yml reads SF_FREE_SHIPPING_OVER), then
 * waits until the API answers on its host port: `--wait` checks only the container's health, and Docker's port
 * forwarding can lag behind it.
 */
export async function recreateApiWithFreeShippingOver(value: number) {
  execFileSync("docker", [...COMPOSE, "up", "-d", "--no-deps", "--wait", "api"], {
    cwd: ROOT,
    stdio: "inherit",
    env: { ...process.env, SF_FREE_SHIPPING_OVER: String(value) },
  });
  for (let i = 0; i < 60; i++) {
    if ((await fetch(`${API_URL}/health`).catch(() => null))?.status === 200) return;
    await new Promise((r) => setTimeout(r, 1000));
  }
  throw new Error(`e2e API not healthy at ${API_URL} after recreating it`);
}

/** The storefront e2e stack's Mailpit (compose.ports.yml), where the API's emails land. */
export const MAILPIT = "http://localhost:38025";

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

/** The first link in a message's HTML that starts with `prefix`, HTML-decoded. */
export function linkIn(mail: Mail, prefix: string): string {
  const href = [...mail.HTML.matchAll(/href="([^"]+)"/g)].map(([, h]) => h.replaceAll("&amp;", "&")).find((h) => h.startsWith(prefix));
  if (!href) throw new Error(`no link starting ${prefix} in "${mail.Subject}"`);
  return href;
}
