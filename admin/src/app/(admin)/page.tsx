import Link from "next/link";
import { redirect } from "next/navigation";
import { api } from "@/lib/api";
import { can, getMe } from "@/lib/auth";
import { getSettings } from "@/lib/store";
import { istDate, money } from "@/lib/utils";
import { brand } from "@/brand";
import { Card } from "@/components/ui/card";
import { DataTable } from "@/components/ui/data-table";
import { PageHeader } from "@/components/ui/page-header";
import { StatusDot } from "@/components/ui/status-dot";
import { firstSection } from "./nav";
import { PAYMENT, STATUS_TONE } from "./orders/labels";

const Empty = ({ children }: { children: string }) => <p className="px-5 py-6 text-center text-ink-muted">{children}</p>;
const more = "text-[13px] text-panel hover:underline";

// No <Suspense>: the page is in the first HTML and shows without JavaScript.
export default async function Dashboard() {
  // The Dashboard needs orders.view; anyone else goes to their first section, or is told they have none.
  const me = await getMe();
  if (!can(me, "orders.view")) {
    const section = firstSection(me.permissions);
    if (section) redirect(section.href);
    return (
      <PageHeader
        title="Waiting for access"
        description="Your account has no sections yet. Ask the store owner to give your role permissions."
      />
    );
  }
  const [settings, { data: d }] = await Promise.all([getSettings(), api().GET("/admin/dashboard")]);
  const name = settings?.name ?? brand.appName;
  const pending = Number(d?.pendingOrders ?? 0);
  const today = Number(d?.ordersToday ?? 0);

  return (
    <div className="grid grid-cols-1 gap-6">
      <PageHeader title="Dashboard" description={`The last 7 days at ${name}`} />
      {!d ? (
        <Card>
          <Empty>The figures couldn&apos;t load. Reload the page to try again.</Empty>
        </Card>
      ) : (
        <>
          <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[1.7fr_1fr]">
            <Card title="Sales">
              <div className="grid gap-4 sm:grid-cols-3">
                {[
                  [money(d.revenue7d), "revenue, last 7 days"],
                  [money(d.revenue30d), "revenue, last 30 days"],
                  [String(d.orders7d), `orders, last 7 days, ${today} today`],
                ].map(([figure, label]) => (
                  <div key={label} className="grid gap-0.5">
                    <p className="text-2xl font-semibold tabular-nums">{figure}</p>
                    <p className="text-[13px] text-ink-muted">{label}</p>
                  </div>
                ))}
              </div>
              <p className="border-t border-line pt-4 text-ink-muted">
                {pending === 0 ? (
                  "No orders are waiting to be confirmed"
                ) : (
                  <>
                    <Link href="/orders?status=Pending" className="font-semibold text-warn hover:underline">
                      {pending === 1 ? "1 order" : `${pending} orders`}
                    </Link>{" "}
                    {pending === 1 ? "is" : "are"} waiting to be confirmed
                  </>
                )}
              </p>
            </Card>
            <Card title="Low stock" actions={<Link href="/products" className={more}>View products</Link>} flush>
              {d.lowStock.length === 0 ? (
                <Empty>Every tracked variant is above its low-stock level.</Empty>
              ) : (
                <DataTable
                  bare
                  rows={d.lowStock}
                  rowKey={(v) => v.variantId}
                  rowHref={(v) => `/products/${v.productId}`}
                  columns={[
                    { header: "Variant", cell: (v) => [v.productName, v.variantName].filter(Boolean).join(", ") },
                    {
                      header: "Stock",
                      className: "text-right tabular-nums",
                      cell: (v) => (Number(v.stock) <= 0 ? <span className="text-danger">{Number(v.stock)}</span> : Number(v.stock)),
                    },
                  ]}
                />
              )}
            </Card>
          </div>
          <Card title="Latest orders" actions={<Link href="/orders" className={more}>View all</Link>} flush>
            {d.latestOrders.length === 0 ? (
              <Empty>The newest orders show here once shoppers check out.</Empty>
            ) : (
              <DataTable
                bare
                rows={d.latestOrders}
                rowKey={(o) => o.id}
                rowHref={(o) => `/orders/${o.number}`}
                columns={[
                  { header: "Order", cell: (o) => `#${o.number}` },
                  { header: "Placed", className: "max-md:hidden", cell: (o) => <span className="text-ink-muted">{istDate(o.createdAt)}</span> },
                  { header: "Customer", className: "max-sm:hidden", cell: (o) => o.email },
                  { header: "Status", cell: (o) => <StatusDot tone={STATUS_TONE[o.status]}>{o.status}</StatusDot> },
                  { header: "Payment", className: "max-md:hidden", cell: (o) => <StatusDot tone={PAYMENT[o.paymentStatus].tone}>{PAYMENT[o.paymentStatus].label}</StatusDot> },
                  { header: "Total", className: "text-right tabular-nums", cell: (o) => money(o.total) },
                ]}
              />
            )}
          </Card>
        </>
      )}
    </div>
  );
}
