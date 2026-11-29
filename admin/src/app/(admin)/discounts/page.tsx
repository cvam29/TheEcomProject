import Link from "next/link";
import { Plus } from "lucide-react";
import { api } from "@/lib/api";
import { can, requirePermission } from "@/lib/auth";
import { flashMessage } from "@/lib/flash";
import { istDate, money } from "@/lib/utils";
import { buttonVariants } from "@/components/ui/button";
import { DataTable } from "@/components/ui/data-table";
import { EmptyState } from "@/components/ui/empty-state";
import { FlashNotice } from "@/components/ui/notice";
import { PageHeader } from "@/components/ui/page-header";
import { StatusDot } from "@/components/ui/status-dot";

const STATUS = {
  Active: { tone: "success", label: "Active" },
  Scheduled: { tone: "warn", label: "Scheduled" },
  Expired: { tone: "idle", label: "Ended" },
  UsedUp: { tone: "idle", label: "Used up" },
  Inactive: { tone: "idle", label: "Inactive" },
} as const;

const dim = (t: string) => <span className="text-ink-muted">{t}</span>;

function runs(startsAt: string | null, endsAt: string | null) {
  if (startsAt && endsAt) return `${istDate(startsAt)} to ${istDate(endsAt)}`;
  if (startsAt) return `From ${istDate(startsAt)}`;
  if (endsAt) return `Until ${istDate(endsAt)}`;
  return "No end date";
}

// No <Suspense>: the page is in the first HTML and shows without JavaScript.
export default async function DiscountsPage({ searchParams }: PageProps<"/discounts">) {
  const me = await requirePermission(["discounts.view", "discounts.manage"]);
  const manage = can(me, "discounts.manage"); // a hint: the API enforces
  const { data: discounts = [] } = await api().GET("/admin/discounts");
  const { saved } = await searchParams;
  const newDiscount = (
    <Link href="/discounts/new" className={buttonVariants({ variant: "primary" })}>
      <Plus aria-hidden strokeWidth={1.5} />
      New discount
    </Link>
  );
  return (
    <div className="grid grid-cols-1 gap-6">
      <PageHeader title="Discounts" description="Codes shoppers enter at checkout" actions={manage && newDiscount} />
      <FlashNotice message={flashMessage(saved)} />
      <DataTable
        rows={discounts}
        rowKey={(d) => d.id}
        rowHref={(d) => `/discounts/${d.id}`}
        empty={<EmptyState action={manage && newDiscount}>{manage ? "Create a discount code for shoppers to use at checkout." : "There are no discounts yet."}</EmptyState>}
        columns={[
          { header: "Code", cell: (d) => d.code },
          { header: "Discount", cell: (d) => `${d.type === "Percent" ? `${Number(d.value)}%` : money(d.value)} off` },
          { header: "Minimum order", className: "max-sm:hidden", cell: (d) => (d.minSubtotal === null ? dim("None") : money(d.minSubtotal)) },
          { header: "Runs", className: "max-md:hidden", cell: (d) => dim(runs(d.startsAt, d.endsAt)) },
          { header: "Used", className: "text-right tabular-nums max-sm:hidden", cell: (d) => (d.maxUses === null ? `${d.usedCount}` : `${d.usedCount} of ${d.maxUses}`) },
          { header: "Status", cell: (d) => <StatusDot tone={STATUS[d.status].tone}>{STATUS[d.status].label}</StatusDot> },
        ]}
        footer={<span>{discounts.length} {discounts.length === 1 ? "discount" : "discounts"}</span>}
      />
    </div>
  );
}
