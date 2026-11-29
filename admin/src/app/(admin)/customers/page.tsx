import Link from "next/link";
import { Search } from "lucide-react";
import { api } from "@/lib/api";
import { requirePermission } from "@/lib/auth";
import { istDate } from "@/lib/utils";
import { Avatar } from "@/components/ui/avatar";
import { Button, buttonVariants } from "@/components/ui/button";
import { DataTable } from "@/components/ui/data-table";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { PageHeader } from "@/components/ui/page-header";
import { StatusDot } from "@/components/ui/status-dot";

const one = (v: string | string[] | undefined) => (typeof v === "string" ? v : "");

// No <Suspense>: the page is in the first HTML and shows without JavaScript.
export default async function CustomersPage({ searchParams }: PageProps<"/customers">) {
  await requirePermission(["customers.view", "customers.manage"]);
  const sp = await searchParams;
  const q = one(sp.q).trim();
  const page = Math.max(1, Math.floor(Number(one(sp.page))) || 1);
  const { data } = await api().GET("/admin/customers", { params: { query: { q: q || undefined, page } } });
  const rows = data?.items ?? [];
  const total = Number(data?.total ?? 0);
  const size = Number(data?.pageSize ?? 20);
  const first = (page - 1) * size + 1;
  const last = Math.min(page * size, total);
  const href = (p: number) => {
    const params = new URLSearchParams();
    if (q) params.set("q", q);
    if (p > 1) params.set("page", String(p));
    return `/customers${params.size ? `?${params}` : ""}`;
  };

  return (
    <div className="grid grid-cols-1 gap-6">
      <PageHeader title="Customers" description="Shoppers with an account. Find guest orders by email under Orders" />
      <form action="/customers" className="flex w-full gap-2 sm:w-auto sm:justify-self-end">
        <label className="relative min-w-0 flex-1 sm:w-72 sm:flex-none">
          <span className="sr-only">Search by name or email</span>
          <Search aria-hidden size={16} strokeWidth={1.5} className="absolute top-2.5 left-3 text-ink-muted" />
          <Input type="search" name="q" defaultValue={q} placeholder="Search by name or email" className="pl-9" />
        </label>
        <Button type="submit">Search</Button>
      </form>
      <DataTable
        rows={rows}
        rowKey={(c) => c.id}
        rowHref={(c) => `/customers/${c.id}`}
        empty={<EmptyState>{q ? "No customers match. Try another name or email." : "Customers show here once shoppers create an account."}</EmptyState>}
        columns={[
          {
            header: "Name",
            cell: (c) => (
              <>
                <Avatar name={c.fullName || c.email} />
                {c.fullName || c.email}
              </>
            ),
          },
          { header: "Email", className: "max-md:hidden", cell: (c) => <span className="text-ink-muted">{c.email}</span> },
          { header: "Phone", className: "max-sm:hidden", cell: (c) => c.phone ?? <span className="text-ink-muted">None</span> },
          { header: "Orders", className: "text-right tabular-nums max-sm:hidden", cell: (c) => Number(c.orderCount) },
          { header: "Joined", className: "max-md:hidden", cell: (c) => <span className="text-ink-muted">{istDate(c.createdAt)}</span> },
          { header: "Status", cell: (c) => (c.isBlocked ? <StatusDot tone="danger">Blocked</StatusDot> : <StatusDot>Active</StatusDot>) },
        ]}
        footer={
          <>
            <span>{total === 0 ? "0 customers" : `${first}–${last} of ${total}`}</span>
            <span className="flex gap-2">
              {page > 1 && (
                <Link href={href(page - 1)} className={buttonVariants({ size: "sm" })}>
                  Previous
                </Link>
              )}
              {last < total && (
                <Link href={href(page + 1)} className={buttonVariants({ size: "sm" })}>
                  Next
                </Link>
              )}
            </span>
          </>
        }
      />
    </div>
  );
}
