import "server-only";

/**
 * The customer's session (spec §7.4): cookie `sf_session`, JSON `{ accessToken, refreshToken, expiresAt }` (expiresAt
 * in epoch ms), httpOnly, SameSite=Lax, Secure in production, 14 days. proxy.ts refreshes it within a minute of expiry.
 * This file imports nothing from the rest of lib, so proxy.ts can use it.
 */
export type Session = { accessToken: string; refreshToken: string; expiresAt: number };

/** API_URL without trailing slashes: the one base every API call is built on (openapi-fetch strips them the same way). */
export const apiBase = () => (process.env.API_URL ?? "").replace(/\/+$/, "");

export const SESSION_COOKIE = "sf_session";

export const sessionCookie = {
  httpOnly: true,
  sameSite: "lax" as const,
  secure: process.env.NODE_ENV === "production",
  maxAge: 60 * 60 * 24 * 14,
  path: "/",
};

/** The cookie's session, or null when there is none or it isn't what we wrote. */
export function parseSession(raw: string | undefined): Session | null {
  if (!raw) return null;
  try {
    const { accessToken, refreshToken, expiresAt } = JSON.parse(raw) as Partial<Session>;
    return typeof accessToken === "string" && accessToken && typeof refreshToken === "string" && refreshToken && typeof expiresAt === "number"
      ? { accessToken, refreshToken, expiresAt }
      : null;
  } catch {
    return null;
  }
}

/** A session from /auth/login's or /auth/refresh's answer. */
export const toSession = (t: { accessToken: string; refreshToken: string; expiresIn: number | string }): Session => ({
  accessToken: t.accessToken,
  refreshToken: t.refreshToken,
  expiresAt: Date.now() + Number(t.expiresIn) * 1000,
});

/**
 * POST /auth/refresh: the new session; null when the API refuses the refresh token (expired, made up, or the user was
 * blocked), so the session is dead; undefined when the API can't be reached or is failing (5xx, 429), so the cookie is
 * kept for the next request rather than signing the customer out over an outage.
 */
export async function refreshSession(refreshToken: string, ip: string | null): Promise<Session | null | undefined> {
  try {
    const headers: Record<string, string> = { "Content-Type": "application/json", "X-Api-Key": process.env.API_KEY ?? "" };
    if (ip) headers["X-Client-IP"] = ip;
    const res = await fetch(`${apiBase()}/auth/refresh`, { method: "POST", headers, body: JSON.stringify({ refreshToken }), cache: "no-store" });
    if (res.ok) return toSession(await res.json());
    return res.status >= 500 || res.status === 429 ? undefined : null;
  } catch {
    return undefined;
  }
}

// Imported on use, so the unit tests (plain Node, which can't resolve "next/headers" from ESM) can load this file.
const jar = async () => (await import("next/headers")).cookies();

/** The signed-in customer's session, or null. */
export async function getSession(): Promise<Session | null> {
  return parseSession((await jar()).get(SESSION_COOKIE)?.value);
}

/** Server Actions and Route Handlers only. */
export async function setSession(session: Session) {
  (await jar()).set(SESSION_COOKIE, JSON.stringify(session), sessionCookie);
}

/** Signs out (Server Actions and Route Handlers only). The customer's cart stays on the server for next time. */
export async function clearSession() {
  (await jar()).delete(SESSION_COOKIE);
}

/**
 * Where to go after signing in: `next` only when it is a path on this site (one leading `/`, not `//` or `/\`, which
 * browsers read as another host, and no control characters or backslashes, which they strip or turn into `/`);
 * otherwise /account.
 */
export function safeNext(next: string | null | undefined): string {
  return typeof next === "string" && /^\/(?![/\\])/.test(next) && !/[\u0000-\u001f\u007f\\]/.test(next) ? next : "/account";
}
