import createClient, { type Client } from "openapi-fetch";
import type { paths } from "./schema";

// Server-side only: the API key must never reach the browser. M1 adds the bearer token.
export function api(): Client<paths> {
  return createClient<paths>({
    baseUrl: process.env.API_URL,
    headers: { "X-Api-Key": process.env.API_KEY ?? "" },
    cache: "no-store",
  });
}
