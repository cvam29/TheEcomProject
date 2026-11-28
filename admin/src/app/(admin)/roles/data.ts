import "server-only";
import { api } from "@/lib/api";

/** Roles plus the full permission list (the Owner role always holds every permission). */
export async function rolesAndPermissions() {
  const { data: roles = [] } = await api().GET("/admin/roles");
  return { roles, allPermissions: roles.find((r) => r.name === "Owner")?.permissions ?? [] };
}
