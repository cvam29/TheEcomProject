import { Suspense } from "react";
import { requirePermission } from "@/lib/auth";
import { createRole } from "../actions";
import { rolesAndPermissions } from "../data";
import { RoleForm } from "../role-form";

async function Content() {
  await requirePermission("staff.manage");
  const { allPermissions } = await rolesAndPermissions();
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold">New role</h1>
      <RoleForm action={createRole} allPermissions={allPermissions} />
    </div>
  );
}

// Request-time content streams behind its own boundary (Cache Components instant navigation).
export default function NewRolePage() {
  return (
    <Suspense fallback={<p>Loading...</p>}>
      <Content />
    </Suspense>
  );
}
