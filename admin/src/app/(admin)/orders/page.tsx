import Link from "next/link";
import { Search } from "lucide-react";
import { api } from "@/lib/api";
import { requirePermission } from "@/lib/auth";
import { istDate, money } from "@/lib/utils";
import { Button, buttonVariants } from "@/components/ui/button";
import { DataTable } from "@/components/ui/data-table";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { PageHeader } from "@/components/ui/page-header";
import { StatusDot } from "@/components/ui/status-dot";
import type { components } from "@/lib/schema";

type Status = components["schemas"]["OrderStatus"];
type Payment = components["schemas"]["PaymentStatus"];

const TABS: { label: string; status?: Status }[] = [
  { label: "All" },
  { label: "Pending", status: "Pending" },
  { label: "Confirmed", status: "Confirmed" },
  { label: "Shipped", status: "Shipped" },
  { label: "Delivered", status: "Delivered" },
  { label: "Cancelled", status: "Cancelled" },
];

const STATUS_TONE = { Pending: "warn", Confirmed: "success", Shipped: "success", Delivered: "success", Cancelled: "idle" } as const;
const PAYMENT: Record<Payment, { tone: "success" | "warn" | "idle"; label: string }> = {
  Unpaid: { tone: "warn", label: "Unpaid" },
  PartiallyPaid: { tone: "warn", label: "Partially paid" },
  Paid: { tone: "success", label: "Paid" },
  PartiallyRefunded: { tone: "idle", label: "Partially refunded" },
  Refunded: { tone: "idle", label: "Refunded" },
};

const one = (v: string | string[] | undefined) => (typeof v === "string" ? v : "");

// No <Suspense>: the page is in the first HTML and shows without JavaScript.
export default async function OrdersPage({ searchParams }: PageProps<"/orders">) {
  await requirePermission(["orders.view", "orders.manage"]);
  const sp = await searchParams;
  const q = one(sp.q).trim();
  const status = TABS.find((t) => t.status && t.status === one(sp.status))?.status;
  const page = Math.max(1, Math.floor(Number(one(sp.page))) || 1);
  const { data } = await api().GET("/admin/orders", { params: { query: { q: q || undefined, status, page } } });
  const rows = data?.items ?? [];
  const total = Number(data?.total ?? 0);
  const size = Number(data?.pageSize ?? 20);

  const href = (s: Status | undefined, p = 1) => {
    const params = new URLSearchParams();
    if (s) params.set("status", s);
    if (q) params.set("q", q);
    if (p > 1) params.set("page", String(p));
    return `/orders${params.size ? `?${params}` : ""}`;
  };
  const first = (page - 1) * size + 1;
  const last = Math.min(page * size, total);

  return (
    <div className="grid grid-cols-1 gap-6">
      <PageHeader title="Orders" description="Orders placed in the storefront" />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <nav aria-label="Order status" className="flex flex-wrap gap-0.5">
          {TABS.map((t) => (
            <Link
              key={t.label}
              href={href(t.status)}
              aria-current={t.status === status ? "page" : undefined}
              className="inline-flex h-[30px] items-center rounded-[7px] border border-transparent px-2.5 text-[13px] font-medium text-ink-muted transition-colors hover:text-ink aria-[current=page]:border-line aria-[current=page]:bg-canvas aria-[current=page]:text-ink motion-reduce:transition-none"
            >
              {t.label}
            </Link>
          ))}
        </nav>
        <form action="/orders" className="flex w-full gap-2 sm:w-auto">
          {status && <input type="hidden" name="status" value={status} />}
          <label className="relative min-w-0 flex-1 sm:w-64 sm:flex-none">
            <span className="sr-only">Search by email or order number</span>
            <Search aria-hidden size={16} strokeWidth={1.5} className="absolute top-2.5 left-3 text-ink-muted" />
            <Input type="search" name="q" defaultValue={q} placeholder="Search by email or order number" className="pl-9" />
          </label>
          <Button type="submit">Search</Button>
        </form>
      </div>
      <DataTable
        rows={rows}
        rowKey={(o) => o.id}
        rowHref={(o) => `/orders/${o.number}`}
        empty={<EmptyState>{q || status ? "No orders match. Try another tab or search." : "Orders show here when shoppers check out."}</EmptyState>}
        columns={[
          { header: "Order", cell: (o) => `#${o.number}` },
          { header: "Placed", className: "max-md:hidden", cell: (o) => <span className="text-ink-muted">{istDate(o.createdAt)}</span> },
          { header: "Customer", cell: (o) => o.email },
          { header: "Status", cell: (o) => <StatusDot tone={STATUS_TONE[o.status]}>{o.status}</StatusDot> },
          { header: "Payment", className: "max-md:hidden", cell: (o) => <StatusDot tone={PAYMENT[o.paymentStatus].tone}>{PAYMENT[o.paymentStatus].label}</StatusDot> },
          { header: "Total", className: "text-right tabular-nums", cell: (o) => money(o.total) },
        ]}
        footer={
          <>
            <span>{total === 0 ? "0 orders" : `${first}–${last} of ${total}`}</span>
            <span className="flex gap-2">
              {page > 1 && (
                <Link href={href(status, page - 1)} className={buttonVariants({ size: "sm" })}>
                  Previous
                </Link>
              )}
              {last < total && (
                <Link href={href(status, page + 1)} className={buttonVariants({ size: "sm" })}>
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
