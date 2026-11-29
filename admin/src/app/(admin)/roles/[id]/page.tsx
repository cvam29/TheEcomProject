import { notFound } from "next/navigation";
import { requirePermission } from "@/lib/auth";
import { deleteRole, updateRole } from "../actions";
import { rolesAndPermissions } from "../data";
import { RoleForm } from "../role-form";

// No <Suspense>: the page is in the first HTML and shows without JavaScript (the layout sets instant = false).
export default async function EditRolePage({ params }: PageProps<"/roles/[id]">) {
  await requirePermission("staff.manage");
  const { id } = await params;
  const { roles, allPermissions } = await rolesAndPermissions();
  const role = roles.find((r) => r.id === id);
  if (!role) notFound();
  return (
    <RoleForm
      action={updateRole.bind(null, id)}
      onDelete={deleteRole.bind(null, id)}
      allPermissions={allPermissions}
      role={role}
      locked={role.name === "Owner"}
    />
  );
}
