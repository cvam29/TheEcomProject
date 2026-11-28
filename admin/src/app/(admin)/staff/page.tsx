import { Suspense } from "react";
import Link from "next/link";
import { api } from "@/lib/api";
import { requirePermission } from "@/lib/auth";
import { flashMessage } from "@/lib/flash";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { DataTable } from "@/components/ui/data-table";
import { EmptyState } from "@/components/ui/empty-state";
import { FlashNotice } from "@/components/ui/notice";
import { PageHeader } from "@/components/ui/page-header";

const newStaff = (
  <Link href="/staff/new" className={buttonVariants({ variant: "primary" })}>
    New staff member
  </Link>
);

async function Content({ searchParams }: PageProps<"/staff">) {
  await requirePermission("staff.manage");
  const sp = await searchParams;
  const page = Math.max(1, Number(sp.page) || 1);
  const { data } = await api().GET("/admin/staff", { params: { query: { page } } });
  if (!data) throw new Error("Could not load staff");
  const pages = Math.ceil(Number(data.total) / Number(data.pageSize));
  return (
    <div className="space-y-6">
      <PageHeader title="Staff" actions={newStaff} />
      <FlashNotice message={flashMessage(sp.saved)} />
      <DataTable
        rows={data.items}
        rowKey={(u) => u.id}
        rowHref={(u) => `/staff/${u.id}`}
        columns={[
          { header: "Name", cell: (u) => u.fullName },
          { header: "Email", cell: (u) => u.email },
          { header: "Roles", cell: (u) => u.roles.join(", ") },
          {
            header: "Status",
            cell: (u) => (u.isBlocked ? <Badge tone="danger">Blocked</Badge> : <Badge tone="success">Active</Badge>),
          },
        ]}
        empty={<EmptyState action={newStaff}>No staff yet. Add the people who run the store and choose their roles.</EmptyState>}
      />
      {pages > 1 && (
        <nav aria-label="Pages" className="flex items-center gap-4 text-sm">
          {page > 1 && (
            <Link href={`/staff?page=${page - 1}`} className={buttonVariants({ size: "sm" })}>
              Previous
            </Link>
          )}
          <span className="text-ink-muted">
            Page {page} of {pages}
          </span>
          {page < pages && (
            <Link href={`/staff?page=${page + 1}`} className={buttonVariants({ size: "sm" })}>
              Next
            </Link>
          )}
        </nav>
      )}
    </div>
  );
}

// Request-time content streams behind its own boundary (Cache Components instant navigation).
export default function StaffPage(props: PageProps<"/staff">) {
  return (
    <Suspense fallback={null}>
      <Content {...props} />
    </Suspense>
  );
}
