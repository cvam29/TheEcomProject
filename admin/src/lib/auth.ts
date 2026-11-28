import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { api } from "./api";
import type { components } from "./schema";

export type Me = components["schemas"]["MeDto"];

/** The signed-in staff user (once per request). No/expired session -> /login; not staff -> /403. */
export const getMe = cache(async (): Promise<Me> => {
  await connection(); // per request, never prerendered
  const { data, response } = await api().GET("/admin/me");
  if (data) return data;
  redirect(response.status === 403 ? "/403" : "/login");
});

/** True if the user has the permission (or any of them). UI hint only; the API enforces. */
export function can(me: Me, p: string | string[]) {
  return (Array.isArray(p) ? p : [p]).some((x) => me.permissions.includes(x));
}

export async function requirePermission(p: string | string[]) {
  const me = await getMe();
  if (!can(me, p)) redirect("/403");
  return me;
}
