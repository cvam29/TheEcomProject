import Link from "next/link";
import { Search } from "lucide-react";
import { api } from "@/lib/api";
import { requirePermission } from "@/lib/auth";
import { istDate, money } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { DataTable } from "@/components/ui/data-table";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { PageHeader } from "@/components/ui/page-header";
import { StatusDot } from "@/components/ui/status-dot";
import { Field, SelectField } from "@/components/ui/field";
import { PAYMENT, STATUS_TONE, type OrderStatus, type PaymentStatus } from "./labels";

const TABS: { label: string; status?: OrderStatus }[] = [
  { label: "All" },
  { label: "Pending", status: "Pending" },
  { label: "Confirmed", status: "Confirmed" },
  { label: "Shipped", status: "Shipped" },
  { label: "Delivered", status: "Delivered" },
  { label: "Cancelled", status: "Cancelled" },
];

const one = (v: string | string[] | undefined) => (typeof v === "string" ? v : "");
const day = (v: string) => (/^\d{4}-\d{2}-\d{2}$/.test(v) ? v : undefined);

// No <Suspense>: the page is in the first HTML and shows without JavaScript.
export default async function OrdersPage({ searchParams }: PageProps<"/orders">) {
  await requirePermission(["orders.view", "orders.manage"]);
  const sp = await searchParams;
  const q = one(sp.q).trim();
  const status = TABS.find((t) => t.status && t.status === one(sp.status))?.status;
  const payment = (Object.keys(PAYMENT) as PaymentStatus[]).find((p) => p === one(sp.payment));
  // From and To are IST calendar days, inclusive; the API takes them as yyyy-MM-dd.
  const from = day(one(sp.from));
  const to = day(one(sp.to));
  const page = Math.max(1, Math.floor(Number(one(sp.page))) || 1);
  const { data } = await api().GET("/admin/orders", { params: { query: { q: q || undefined, status, paymentStatus: payment, from, to, page } } });
  const rows = data?.items ?? [];
  const total = Number(data?.total ?? 0);
  const size = Number(data?.pageSize ?? 20);

  const filtered = Boolean(q || payment || from || to);
  const href = (s: OrderStatus | undefined, p = 1) => {
    const params = new URLSearchParams();
    if (s) params.set("status", s);
    if (q) params.set("q", q);
    if (payment) params.set("payment", payment);
    if (from) params.set("from", from);
    if (to) params.set("to", to);
    if (p > 1) params.set("page", String(p));
    return `/orders${params.size ? `?${params}` : ""}`;
  };
  const first = (page - 1) * size + 1;
  const last = Math.min(page * size, total);

  return (
    <div className="grid grid-cols-1 gap-6">
      <PageHeader title="Orders" description="Orders placed in the storefront" />
      {/* One GET form: the search box and the filters go together, so it all works without JavaScript. */}
      <form action="/orders" className="grid gap-4">
        {status && <input type="hidden" name="status" value={status} />}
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
          <div className="flex w-full gap-2 sm:w-auto">
            <label className="relative min-w-0 flex-1 sm:w-72 sm:flex-none">
              <span className="sr-only">Search by email or order number</span>
              <Search aria-hidden size={16} strokeWidth={1.5} className="absolute top-2.5 left-3 text-ink-muted" />
              <Input type="search" name="q" defaultValue={q} placeholder="Search by email or order number" className="pl-9" />
            </label>
            <Button type="submit">Search</Button>
          </div>
        </div>
        <div className="grid grid-cols-2 items-end gap-3 sm:flex sm:flex-wrap">
          <div className="col-span-2 sm:w-48">
            <SelectField label="Payment" name="payment" defaultValue={payment ?? ""}>
              <option value="">Any payment</option>
              {Object.entries(PAYMENT).map(([value, p]) => (
                <option key={value} value={value}>
                  {p.label}
                </option>
              ))}
            </SelectField>
          </div>
          <div className="sm:w-40">
            <Field label="From" name="from" type="date" defaultValue={from ?? ""} />
          </div>
          <div className="sm:w-40">
            <Field label="To" name="to" type="date" defaultValue={to ?? ""} />
          </div>
          {filtered && (
            <Link href={status ? `/orders?status=${status}` : "/orders"} className={buttonVariants({ variant: "ghost" })}>
              Clear filters
            </Link>
          )}
        </div>
      </form>
      <DataTable
        rows={rows}
        rowKey={(o) => o.id}
        rowHref={(o) => `/orders/${o.number}`}
        empty={<EmptyState>{filtered || status ? "No orders match. Try another tab, search or date range." : "Orders show here when shoppers check out."}</EmptyState>}
        columns={[
          { header: "Order", cell: (o) => `#${o.number}` },
          { header: "Placed", className: "max-md:hidden", cell: (o) => <span className="text-ink-muted">{istDate(o.createdAt)}</span> },
          { header: "Customer", cell: (o) => o.email, suffix: (o) => o.isGuest && <Badge>Guest</Badge> },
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
