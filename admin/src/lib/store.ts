import "server-only";
import { cache } from "react";
import { connection } from "next/server";
import { api } from "./api";
import type { components } from "./schema";

export type StoreSettings = components["schemas"]["StoreSettingsDto"];

/** The store this admin belongs to (once per request), or null if the API can't say: callers fall back to brand.appName. */
export const getSettings = cache(async (): Promise<StoreSettings | null> => {
  await connection();
  try {
    return (await api().GET("/store/settings")).data ?? null;
  } catch {
    return null;
  }
});
