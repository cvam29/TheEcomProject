import { requirePermission } from "@/lib/auth";
import { rolesAndPermissions } from "../../roles/data";
import { countLabel } from "../../roles/permissions";
import { createStaff } from "../actions";
import { StaffForm } from "../staff-form";

// No <Suspense>: the page is in the first HTML and shows without JavaScript (the layout sets instant = false).
export default async function NewStaffPage() {
  await requirePermission("staff.manage");
  const { roles, allPermissions } = await rolesAndPermissions();
  return (
    <StaffForm action={createStaff} roles={roles.map((r) => ({ name: r.name, summary: countLabel(r.permissions, allPermissions) }))} />
  );
}
