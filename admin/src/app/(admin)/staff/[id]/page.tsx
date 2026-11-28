import { Suspense } from "react";
import { notFound } from "next/navigation";
import { api } from "@/lib/api";
import { requirePermission } from "@/lib/auth";
import { PageHeader } from "@/components/ui/page-header";
import { updateStaff } from "../actions";
import { StaffForm } from "../staff-form";

async function Content({ params }: PageProps<"/staff/[id]">) {
  await requirePermission("staff.manage");
  const { id } = await params;
  const [{ data: staff }, { data: roles = [] }] = await Promise.all([
    api().GET("/admin/staff/{id}", { params: { path: { id } } }),
    api().GET("/admin/roles"),
  ]);
  if (!staff) notFound();
  return (
    <div className="space-y-6">
      <PageHeader title={staff.fullName || staff.email} description={staff.email} />
      <StaffForm
        action={updateStaff.bind(null, id)}
        roles={roles.map((r) => ({ name: r.name, permissions: r.permissions.length }))}
        staff={staff}
      />
    </div>
  );
}

// Request-time content streams behind its own boundary (Cache Components instant navigation).
export default function EditStaffPage(props: PageProps<"/staff/[id]">) {
  return (
    <Suspense fallback={null}>
      <Content {...props} />
    </Suspense>
  );
}
