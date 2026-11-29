import { notFound } from "next/navigation";
import { requirePermission } from "@/lib/auth";
import { Notice } from "@/components/ui/notice";
import { PageHeader } from "@/components/ui/page-header";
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
  const locked = role.name === "Owner";
  return (
    <div className="space-y-6">
      <PageHeader title={role.name} />
      {locked && (
        <div className="max-w-[560px]">
          <Notice>The Owner role always has every permission and can&apos;t be edited.</Notice>
        </div>
      )}
      <RoleForm
        action={updateRole.bind(null, id)}
        onDelete={deleteRole.bind(null, id)}
        allPermissions={allPermissions}
        role={role}
        locked={locked}
      />
    </div>
  );
}
