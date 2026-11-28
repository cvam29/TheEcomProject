import { Suspense } from "react";
import Link from "next/link";
import { requirePermission } from "@/lib/auth";
import { flashMessage } from "@/lib/flash";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { DataTable } from "@/components/ui/data-table";
import { FlashNotice } from "@/components/ui/notice";
import { PageHeader } from "@/components/ui/page-header";
import { rolesAndPermissions } from "./data";
import { summarize } from "./permissions";

async function Content({ searchParams }: PageProps<"/roles">) {
  await requirePermission("staff.manage");
  const { roles } = await rolesAndPermissions();
  const { saved } = await searchParams;
  return (
    <div className="space-y-6">
      <PageHeader
        title="Roles"
        actions={
          <Link href="/roles/new" className={buttonVariants({ variant: "primary" })}>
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
            header: "Name",
            cell: (r) => r.name,
            suffix: (r) => r.name === "Owner" && <Badge>Locked</Badge>,
          },
          {
            header: "Permissions",
            className: "w-full max-w-0", // takes the remaining width; the list truncates inside it
            cell: (r) => {
              const list = summarize(r.permissions);
              return (
                <span className="flex min-w-0 gap-3">
                  <span className="w-[2ch] shrink-0 text-right tabular-nums">{r.permissions.length}</span>
                  <span className="min-w-0 truncate text-ink-muted" title={list}>
                    {list}
                  </span>
                </span>
              );
            },
          },
        ]}
      />
    </div>
  );
}

// Request-time content streams behind its own boundary (Cache Components instant navigation).
export default function RolesPage(props: PageProps<"/roles">) {
  return (
    <Suspense fallback={null}>
      <Content {...props} />
    </Suspense>
  );
}
