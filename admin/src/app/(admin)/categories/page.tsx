import Link from "next/link";
import { Plus } from "lucide-react";
import { can, requirePermission } from "@/lib/auth";
import { failureMessage, flashMessage } from "@/lib/flash";
import { buttonVariants } from "@/components/ui/button";
import { DataTable } from "@/components/ui/data-table";
import { EmptyState } from "@/components/ui/empty-state";
import { FlashNotice, Notice } from "@/components/ui/notice";
import { PageHeader } from "@/components/ui/page-header";
import { StatusDot } from "@/components/ui/status-dot";
import { MoveButtons } from "@/components/move-buttons";
import { reorderCategories } from "./actions";
import { categoryRows, type Row } from "./data";

// No <Suspense>: the page is in the first HTML and shows without JavaScript.
export default async function CategoriesPage({ searchParams }: PageProps<"/categories">) {
  const me = await requirePermission(["categories.view", "categories.manage"]);
  const manage = can(me, "categories.manage"); // a hint: the API enforces
  const rows = await categoryRows();
  const { saved, failed } = await searchParams;
  const failure = failureMessage(failed);
  const newCategory = (
    <Link href="/categories/new" className={buttonVariants({ variant: "primary" })}>
      <Plus aria-hidden strokeWidth={1.5} />
      New category
    </Link>
  );
  return (
    <div className="grid gap-6">
      <PageHeader title="Categories" description="How products are grouped in the storefront" actions={manage && newCategory} />
      <FlashNotice message={flashMessage(saved)} />
      {failure && <Notice tone="danger">{failure}</Notice>}
      <DataTable
        rows={rows}
        rowKey={(r) => r.id}
        rowHref={manage ? (r) => `/categories/${r.id}` : undefined}
        empty={<EmptyState action={manage && newCategory}>{manage ? "Add your first category to group products." : "There are no categories yet."}</EmptyState>}
        columns={[
          {
            header: "Name",
            cell: (r) => (
              <span className={r.depth ? "inline-block font-normal" : "inline-block"} style={{ paddingLeft: r.depth * 24 }}>
                {r.name}
              </span>
            ),
          },
          { header: "Slug", className: "max-sm:hidden", cell: (r) => <span className="text-ink-muted">{r.slug}</span> },
          { header: "Status", cell: (r) => <StatusDot tone={r.isActive ? "success" : "idle"}>{r.isActive ? "Active" : "Inactive"}</StatusDot> },
          ...(manage
            ? [
                {
                  header: "Order",
                  className: "relative z-10 w-px text-right", // above the row link's overlay, so the buttons take their own clicks
                  cell: (r: Row) => <MoveButtons name={r.name} ids={r.siblings} index={r.index} action={reorderCategories} />,
                },
              ]
            : []),
        ]}
        footer={<span>{rows.length} {rows.length === 1 ? "category" : "categories"}</span>}
      />
    </div>
  );
}
