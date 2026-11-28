import "server-only";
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
    fetch: f,
  });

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
