import { Suspense } from "react";
import { api } from "@/lib/api";
import { requirePermission } from "@/lib/auth";
import { PageHeader } from "@/components/ui/page-header";
import { createStaff } from "../actions";
import { StaffForm } from "../staff-form";

async function Content() {
  await requirePermission("staff.manage");
  const { data: roles = [] } = await api().GET("/admin/roles");
  return (
    <div className="space-y-6">
      <PageHeader title="New staff member" />
      <StaffForm action={createStaff} roles={roles.map((r) => ({ name: r.name, permissions: r.permissions.length }))} />
    </div>
  );
}

// Request-time content streams behind its own boundary (Cache Components instant navigation).
export default function NewStaffPage() {
  return (
    <Suspense fallback={null}>
      <Content />
    </Suspense>
  );
}
