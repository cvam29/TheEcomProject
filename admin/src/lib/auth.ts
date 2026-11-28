import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { api } from "./api";
import type { components } from "./schema";

export type Me = components["schemas"]["MeDto"];

/** GET /admin/me once per request, without redirecting (the shell and /403 use it: redirecting there would loop). */
export const fetchMe = cache(async () => {
  await connection(); // per request, never prerendered
  const { data, response } = await api().GET("/admin/me");
  return { me: data, status: response.status };
});

/** The signed-in staff user. No/expired session -> /login; not staff -> /403. */
export async function getMe(): Promise<Me> {
  const { me, status } = await fetchMe();
  if (me) return me;
  redirect(status === 403 ? "/403" : "/login");
}

/** True if the user has the permission (or any of them). UI hint only; the API enforces. */
export function can(me: Me, p: string | string[]) {
  return (Array.isArray(p) ? p : [p]).some((x) => me.permissions.includes(x));
}

export async function requirePermission(p: string | string[]) {
  const me = await getMe();
  if (!can(me, p)) redirect("/403");
  return me;
}
