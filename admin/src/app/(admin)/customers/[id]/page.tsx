import { notFound } from "next/navigation";
import { api } from "@/lib/api";
import { can, requirePermission } from "@/lib/auth";
import { flashMessage } from "@/lib/flash";
import { istDate, money } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { DataTable } from "@/components/ui/data-table";
import { EmptyState } from "@/components/ui/empty-state";
import { Facts } from "@/components/ui/facts";
import { FormPage } from "@/components/ui/form-page";
import { FlashNotice } from "@/components/ui/notice";
import { StatusDot } from "@/components/ui/status-dot";
import { currentTab, Tabs } from "@/components/ui/tabs";
import { PAYMENT, STATUS_TONE } from "../../orders/labels";
import { setBlocked } from "../actions";
import { AccessForm } from "../access-form";

const TABS = [
  { id: "overview", label: "Overview" },
  { id: "addresses", label: "Addresses" },
];

// No <Suspense>: the page is in the first HTML and shows without JavaScript.
export default async function CustomerPage({ params, searchParams }: PageProps<"/customers/[id]">) {
  const me = await requirePermission(["customers.view", "customers.manage"]);
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const tab = currentTab(TABS, sp.tab);
  const [{ data: c }, states] = await Promise.all([
    api().GET("/admin/customers/{id}", { params: { path: { id } } }),
    tab === "addresses" ? api().GET("/store/states").then((r) => r.data ?? []) : [],
  ]);
  if (!c) notFound(); // staff ids are 404 too
  const orders = c.orders.length;

  const header = {
    back: { href: "/customers", label: "Customers" },
    title: c.fullName || c.email,
    description: `Customer since ${istDate(c.createdAt)}`,
    tabs: <Tabs path={`/customers/${id}`} tabs={TABS} current={sp.tab} />,
  };

  if (tab === "addresses") {
    const stateName = (code: string) => states.find((s) => s.code === code)?.name ?? code;
    return (
      <FormPage {...header} wide>
        {c.addresses.length === 0 ? (
          <EmptyState>{c.fullName || "This customer"} hasn&apos;t saved an address. They can add one at checkout or in their account.</EmptyState>
        ) : (
          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {c.addresses.map((a) => (
              <Card key={a.id} title={a.label} actions={a.isDefault && <Badge>Default</Badge>}>
                <address className="grid gap-0.5 not-italic">
                  <span>{a.fullName}</span>
                  <span>{[a.line1, a.line2].filter(Boolean).join(", ")}</span>
                  <span>
                    {a.city} {a.pincode}, {stateName(a.stateCode)}
                  </span>
                  <span className="text-ink-muted">{a.phone}</span>
                </address>
              </Card>
            ))}
          </div>
        )}
      </FormPage>
    );
  }

  return (
    <FormPage
      {...header}
      side={
        <>
          <Card title="Details">
            <Facts
              rows={[
                ["Email", c.email],
                ["Phone", c.phone],
                ["Joined", istDate(c.createdAt)],
                ["Spent", money(c.totalSpent)],
              ]}
            />
          </Card>
          {can(me, "customers.manage") ? (
            <AccessForm action={setBlocked.bind(null, id)} isBlocked={c.isBlocked} />
          ) : (
            <Card title="Access">{c.isBlocked ? <StatusDot tone="danger">Blocked</StatusDot> : <StatusDot>Active</StatusDot>}</Card>
          )}
        </>
      }
    >
      <FlashNotice message={flashMessage(sp.saved)} />
      <Card title="Orders" actions={<p className="text-[13px] text-ink-muted">{orders === 1 ? "1 order" : `${orders} orders`}</p>} flush>
        {orders === 0 ? (
          <p className="px-5 py-6 text-center text-ink-muted">No orders yet.</p>
        ) : (
          <OrdersTable rows={c.orders} />
        )}
      </Card>
    </FormPage>
  );
}

function OrdersTable({ rows }: { rows: { number: string; createdAt: string; status: keyof typeof STATUS_TONE; paymentStatus: keyof typeof PAYMENT; total: number | string }[] }) {
  return (
    <DataTable
        bare
        rows={rows}
        rowKey={(o) => o.number}
        rowHref={(o) => `/orders/${o.number}`}
        columns={[
          { header: "Order", cell: (o) => `#${o.number}` },
          { header: "Placed", className: "max-sm:hidden", cell: (o) => <span className="text-ink-muted">{istDate(o.createdAt)}</span> },
          { header: "Status", cell: (o) => <StatusDot tone={STATUS_TONE[o.status]}>{o.status}</StatusDot> },
          { header: "Payment", className: "max-md:hidden", cell: (o) => <StatusDot tone={PAYMENT[o.paymentStatus].tone}>{PAYMENT[o.paymentStatus].label}</StatusDot> },
          { header: "Total", className: "text-right tabular-nums", cell: (o) => money(o.total) },
        ]}
      />
  );
}
