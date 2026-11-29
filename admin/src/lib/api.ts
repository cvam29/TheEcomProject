import "server-only";
import { headers } from "next/headers";
import createClient, { type Client } from "openapi-fetch";
import type { paths } from "./schema";
import { getSession, setSession, type Session } from "./session";

// Server-side only: the API key and the staff token never reach the browser.
export const api = (): Client<paths> => client(authedFetch);

const client = (f: (req: Request) => Promise<Response> = fetch) =>
  createClient<paths>({
    baseUrl: process.env.API_URL,
    headers: { "X-Api-Key": process.env.API_KEY ?? "" },
    cache: "no-store",
    fetch: async (req) => f(await withClientIp(req)),
  });

/**
 * Forwards the browser's IP as X-Client-IP (the API trusts it because the request carries the key; spec 7.2).
 * The first x-forwarded-for entry is the client as Vercel or the nearest proxy saw it; x-real-ip is the fallback.
 */
async function withClientIp(req: Request) {
  const h = await headers();
  const ip = h.get("x-forwarded-for")?.split(",")[0].trim() || h.get("x-real-ip");
  if (ip) req.headers.set("X-Client-IP", ip);
  return req;
}

/** Adds the session's bearer token; on 401 refreshes once and retries. /auth/* calls go through untouched. */
async function authedFetch(req: Request): Promise<Response> {
  const session = new URL(req.url).pathname.startsWith("/auth/") ? null : await getSession();
  if (!session || req.headers.has("Authorization")) return fetch(req);

  const retry = req.clone();
  const res = await fetch(withToken(req, session.accessToken));
  if (res.status !== 401) return res;

  const fresh = await refresh(session.refreshToken);
  if (!fresh) return res;
  // Persisting works in Server Actions; during a render cookies are read-only, so the next request refreshes again.
  // ponytail: refresh in proxy.ts if per-render refreshes after token expiry ever show up in API load.
  await setSession(fresh).catch(() => {});
  return fetch(withToken(retry, fresh.accessToken));
}

function withToken(req: Request, token: string) {
  req.headers.set("Authorization", `Bearer ${token}`);
  return req;
}

async function refresh(refreshToken: string): Promise<Session | null> {
  const { data } = await client().POST("/auth/refresh", { body: { refreshToken } });
  return data?.accessToken && data.refreshToken ? { accessToken: data.accessToken, refreshToken: data.refreshToken } : null;
}

/** A readable message from an API ProblemDetails error. */
export function problemMessage(error: unknown): string {
  const p = error as { title?: string; errors?: Record<string, string[]> } | undefined;
  if (p?.errors) return Object.values(p.errors).flat().join(" ");
  return p?.title ?? "Something went wrong";
}

/**
 * A form-action error: the readable message, plus the field a 409 `duplicate` names (so the form can mark it).
 * Pass the response status so a 403 (no body) reads as a permission problem rather than "Something went wrong".
 */
export const formError = (error: unknown, status?: number): { error: string; field?: string } =>
  status === 403
    ? { error: "You don't have permission to do that." }
    : { error: problemMessage(error), field: (error as { field?: string } | undefined)?.field };
