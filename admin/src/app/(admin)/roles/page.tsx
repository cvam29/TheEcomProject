import Link from "next/link";
import { Plus } from "lucide-react";
import { requirePermission } from "@/lib/auth";
import { flashMessage } from "@/lib/flash";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { DataTable } from "@/components/ui/data-table";
import { FlashNotice } from "@/components/ui/notice";
import { PageHeader } from "@/components/ui/page-header";
import { rolesAndPermissions } from "./data";
import { holdsAll, summarize } from "./permissions";

// No <Suspense>: the page is in the first HTML and shows without JavaScript (the layout sets instant = false).
export default async function RolesPage({ searchParams }: PageProps<"/roles">) {
  await requirePermission("staff.manage");
  const { roles, allPermissions } = await rolesAndPermissions();
  const { saved } = await searchParams;
  return (
    <div className="grid gap-6">
      <PageHeader
        title="Roles"
        description="What each group of staff can see and change"
        actions={
          <Link href="/roles/new" className={buttonVariants({ variant: "primary" })}>
            <Plus aria-hidden strokeWidth={1.5} />
            New role
          </Link>
        }
      />
      <FlashNotice message={flashMessage(saved)} />
      <DataTable
        rows={roles}
        rowKey={(r) => r.id}
        rowHref={(r) => `/roles/${r.id}`}
        columns={[
          {
            header: "Role",
            cell: (r) => r.name,
            suffix: (r) => r.name === "Owner" && <Badge>Locked</Badge>,
          },
          {
            header: "Permissions",
            className: "w-full max-w-0 min-w-48", // takes the remaining width; the list truncates inside it (the table scrolls below 12rem)
            cell: (r) => {
              const list = holdsAll(r.permissions, allPermissions) ? "Everything" : summarize(r.permissions) || "None";
              return (
                <span className="block truncate text-ink-muted" title={list}>
                  {list}
                </span>
              );
            },
          },
        ]}
      />
    </div>
  );
}
