import { notFound } from "next/navigation";
import { api } from "@/lib/api";
import { requirePermission } from "@/lib/auth";
import { DataTable } from "@/components/ui/data-table";
import { EmptyState } from "@/components/ui/empty-state";
import { FormPage } from "@/components/ui/form-page";
import { currentTab, Tabs } from "@/components/ui/tabs";
import { rolesAndPermissions } from "../../roles/data";
import { capitalize, countLabel, levels } from "../../roles/permissions";
import { updateStaff } from "../actions";
import { StaffForm } from "../staff-form";

const TABS = [
  { id: "details", label: "Details" },
  { id: "permissions", label: "Permissions" },
];

// No <Suspense>: the page is in the first HTML and shows without JavaScript (the layout sets instant = false).
export default async function EditStaffPage({ params, searchParams }: PageProps<"/staff/[id]">) {
  await requirePermission("staff.manage");
  const [{ id }, { tab }] = await Promise.all([params, searchParams]);
  const [{ data: staff }, { roles, allPermissions }] = await Promise.all([
    api().GET("/admin/staff/{id}", { params: { path: { id } } }),
    rolesAndPermissions(),
  ]);
  if (!staff) notFound();
  const tabs = <Tabs path={`/staff/${id}`} tabs={TABS} current={tab} />;

  if (currentTab(TABS, tab) === "details")
    return (
      <StaffForm
        action={updateStaff.bind(null, id)}
        roles={roles.map((r) => ({ name: r.name, summary: countLabel(r.permissions, allPermissions) }))}
        staff={staff}
        tabs={tabs}
      />
    );

  // What this person can do: everything their roles hold together.
  const held = levels(roles.filter((r) => staff.roles.includes(r.name)).flatMap((r) => r.permissions));
  return (
    <FormPage back={{ href: "/staff", label: "Staff" }} title={staff.fullName || staff.email} description={staff.email} tabs={tabs}>
      <DataTable
        rows={held}
        rowKey={([area]) => area}
        columns={[
          { header: "Area", cell: ([area]) => <span className="font-medium">{capitalize(area)}</span> },
          { header: "Access", className: "w-full", cell: ([, level]) => capitalize(level) },
        ]}
        empty={<EmptyState>Give them a role on the Details tab to let them into the admin.</EmptyState>}
        footer="Everything their roles allow together. Change their roles on the Details tab."
      />
    </FormPage>
  );
}
