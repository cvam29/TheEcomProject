import { api } from "@/lib/api";
import { requirePermission } from "@/lib/auth";
import { PageHeader } from "@/components/ui/page-header";
import { createStaff } from "../actions";
import { StaffForm } from "../staff-form";

// No <Suspense>: the page is in the first HTML and shows without JavaScript (the layout sets instant = false).
export default async function NewStaffPage() {
  await requirePermission("staff.manage");
  const { data: roles = [] } = await api().GET("/admin/roles");
  return (
    <div className="space-y-6">
      <PageHeader title="New staff member" />
      <StaffForm action={createStaff} roles={roles.map((r) => ({ name: r.name, permissions: r.permissions.length }))} />
    </div>
  );
}
