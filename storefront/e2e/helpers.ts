import { resolve } from "node:path";
import type { Browser } from "@playwright/test";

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

/** A context with JavaScript off, at phone width unless told otherwise. */
export const noJs = (browser: Browser, viewport = { width: 390, height: 844 }) => browser.newContext({ javaScriptEnabled: false, viewport });
