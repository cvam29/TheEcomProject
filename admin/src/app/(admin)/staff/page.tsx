import Link from "next/link";
import { Plus } from "lucide-react";
import { api } from "@/lib/api";
import { requirePermission } from "@/lib/auth";
import { flashMessage } from "@/lib/flash";
import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { DataTable } from "@/components/ui/data-table";
import { EmptyState } from "@/components/ui/empty-state";
import { FlashNotice } from "@/components/ui/notice";
import { PageHeader } from "@/components/ui/page-header";
import { StatusDot } from "@/components/ui/status-dot";

const newStaff = (
  <Link href="/staff/new" className={buttonVariants({ variant: "primary" })}>
    <Plus aria-hidden strokeWidth={1.5} />
    New staff member
  </Link>
);

// No <Suspense>: the page is in the first HTML and shows without JavaScript (the layout sets instant = false).
export default async function StaffPage({ searchParams }: PageProps<"/staff">) {
  await requirePermission("staff.manage");
  const sp = await searchParams;
  const page = Math.max(1, Number(sp.page) || 1);
  const { data } = await api().GET("/admin/staff", { params: { query: { page } } });
  if (!data) throw new Error("Could not load staff");
  const total = Number(data.total), size = Number(data.pageSize);
  const pages = Math.ceil(total / size);
  const first = (page - 1) * size + 1;
  return (
    <div className="grid gap-6">
      <PageHeader title="Staff" description="People who can log in to this admin" actions={newStaff} />
      <FlashNotice message={flashMessage(sp.saved)} />
      <DataTable
        rows={data.items}
        rowKey={(u) => u.id}
        rowHref={(u) => `/staff/${u.id}`}
        columns={[
          {
            header: "Name",
            cell: (u) => (
              <>
                <Avatar name={u.fullName || u.email} />
                {u.fullName}
              </>
            ),
          },
          { header: "Email", cell: (u) => <span className="text-ink-muted">{u.email}</span> },
          {
            header: "Roles",
            cell: (u) => (
              <span className="flex gap-1">
                {u.roles.map((r) => (
                  <Badge key={r}>{r}</Badge>
                ))}
              </span>
            ),
          },
          {
            header: "Status",
            cell: (u) => (u.isBlocked ? <StatusDot tone="danger">Blocked</StatusDot> : <StatusDot>Active</StatusDot>),
          },
        ]}
        empty={<EmptyState action={newStaff}>Add the people who run the store and choose what each of them can do.</EmptyState>}
        footer={
          <>
            <span className="tabular-nums">
              {first}–{first + data.items.length - 1} of {total}
            </span>
            {pages > 1 && (
              <nav aria-label="Pages" className="flex gap-1.5">
                {page > 1 && (
                  <Link href={`/staff?page=${page - 1}`} className={buttonVariants({ size: "sm" })}>
                    Previous
                  </Link>
                )}
                {page < pages && (
                  <Link href={`/staff?page=${page + 1}`} className={buttonVariants({ size: "sm" })}>
                    Next
                  </Link>
                )}
              </nav>
            )}
          </>
        }
      />
    </div>
  );
}
