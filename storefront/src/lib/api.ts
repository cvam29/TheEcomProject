import "server-only";
import createClient, { type Client } from "openapi-fetch";
import type { paths } from "./schema";
import { apiBase } from "./session.ts";

/** The shopper's IP: the first x-forwarded-for entry (the client as Vercel or the nearest proxy saw it), else x-real-ip. */
export async function clientIp(): Promise<string | null> {
  // Imported on use, so the unit tests (plain Node, which can't resolve "next/headers" from ESM) can load this file.
  const { headers } = await import("next/headers");
  const h = await headers();
  return h.get("x-forwarded-for")?.split(",")[0].trim() || h.get("x-real-ip") || null;
}

/**
 * The one API client, server side only: the key, the shopper's IP (X-Client-IP, which the API's rate limiter
 * buckets by) and the customer's Bearer token never reach the browser. Pass `ip` when the caller has already read
 * it, as the cached catalog getters must (request headers and cookies can't be read inside a cache scope); otherwise
 * it is read from this request, and so is the signed-in customer's token (sf_session). `bearer` overrides the token
 * (sign-in uses the one it has just been given).
 */
export const api = (ip?: string | null, bearer?: string): Client<paths> =>
  createClient<paths>({
    baseUrl: apiBase(),
    headers: { "X-Api-Key": process.env.API_KEY ?? "" },
    cache: "no-store",
    fetch: async (req) => {
      const shopper = ip === undefined ? await clientIp() : ip;
      if (shopper) req.headers.set("X-Client-IP", shopper);
      const token = bearer ?? (ip === undefined ? (await (await import("./session.ts")).getSession())?.accessToken : undefined);
      if (token) req.headers.set("Authorization", `Bearer ${token}`);
      return fetch(req);
    },
  });

/** A ProblemDetails body (docs/STOREFRONT.md "Errors"). */
type Problem = { status?: number; title?: string; code?: string; errors?: Record<string, string[]> };

/** A non-2xx API answer, thrown by the catalog getters so a page can show it through failureView. */
export class ApiError extends Error {
  status: number;
  problem: Problem;
  constructor(status: number, problem: unknown) {
    super(`API answered ${status}`);
    this.status = status;
    this.problem = (problem ?? {}) as Problem;
  }
}

export type FailureView = {
  kind: "not-found" | "unreachable" | "rate-limited" | "invalid";
  /** A message per request field (from a 400 ValidationProblem), to show next to it. */
  fields: Record<string, string>;
  /** A 409's `code` (cart_closed, out_of_stock, …). */
  code?: string;
  message: string;
};

/** Turns a ProblemDetails, an ApiError or a thrown fetch into what a page shows. */
export function failureView(error: unknown): FailureView {
  const p: Problem = error instanceof ApiError ? { ...error.problem, status: error.status } : ((error ?? {}) as Problem);
  const status = error instanceof TypeError ? 0 : (p.status ?? 0);
  if (status === 404) return { kind: "not-found", fields: {}, message: "The link may be old, or the product may no longer be sold." };
  if (status === 429) return { kind: "rate-limited", fields: {}, message: "Too many requests from your connection. Wait a minute, then try again." };
  if (status >= 400 && status < 500) {
    // 401 and 403 mean the shop's own key or the customer's token is wrong, which would otherwise leave no trace.
    if (status === 401 || status === 403) console.error(`storefront: API call failed (status ${status})`);
    const fields = Object.fromEntries(Object.entries(p.errors ?? {}).map(([k, v]) => [k, v.join(" ")]));
    return { kind: "invalid", fields, code: p.code, message: p.errors ? "Check the marked fields" : (p.title ?? "That didn't work. Try again.") };
  }
  // A thrown fetch (network down, DNS), a 5xx, or anything else unexpected.
  // Only the status: a URL, query or header can carry a guest order token.
  console.error(`storefront: API call failed (unreachable, status ${status || "none"})`);
  return { kind: "unreachable", fields: {}, message: "We can't reach the shop right now. Try again in a minute." };
}
