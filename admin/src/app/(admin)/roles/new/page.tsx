import { requirePermission } from "@/lib/auth";
import { createRole } from "../actions";
import { rolesAndPermissions } from "../data";
import { RoleForm } from "../role-form";

// No <Suspense>: the page is in the first HTML and shows without JavaScript (the layout sets instant = false).
export default async function NewRolePage() {
  await requirePermission("staff.manage");
  const { allPermissions } = await rolesAndPermissions();
  return <RoleForm action={createRole} allPermissions={allPermissions} />;
}
