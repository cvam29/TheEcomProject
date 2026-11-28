import { Suspense } from "react";
import { api } from "@/lib/api";
import { requirePermission } from "@/lib/auth";
import { createStaff } from "../actions";
import { StaffForm } from "../staff-form";

async function Content() {
  await requirePermission("staff.manage");
  const { data: roles = [] } = await api().GET("/admin/roles");
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold">New staff member</h1>
      <StaffForm action={createStaff} roleNames={roles.map((r) => r.name)} />
    </div>
  );
}

// Request-time content streams behind its own boundary (Cache Components instant navigation).
export default function NewStaffPage() {
  return (
    <Suspense fallback={<p>Loading...</p>}>
      <Content />
    </Suspense>
  );
}
