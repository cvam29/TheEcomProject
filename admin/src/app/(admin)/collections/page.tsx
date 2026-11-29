import Link from "next/link";
import { Plus } from "lucide-react";
import { api } from "@/lib/api";
import { can, requirePermission } from "@/lib/auth";
import { flashMessage } from "@/lib/flash";
import { buttonVariants } from "@/components/ui/button";
import { DataTable } from "@/components/ui/data-table";
import { EmptyState } from "@/components/ui/empty-state";
import { FlashNotice } from "@/components/ui/notice";
import { PageHeader } from "@/components/ui/page-header";
import { StatusDot } from "@/components/ui/status-dot";

// No <Suspense>: the page is in the first HTML and shows without JavaScript.
export default async function CollectionsPage({ searchParams }: PageProps<"/collections">) {
  const me = await requirePermission(["products.view", "products.manage"]);
  const manage = can(me, "products.manage"); // a hint: the API enforces
  const { data: collections = [] } = await api().GET("/admin/collections");
  const { saved } = await searchParams;
  const newCollection = (
    <Link href="/collections/new" className={buttonVariants({ variant: "primary" })}>
      <Plus aria-hidden strokeWidth={1.5} />
      New collection
    </Link>
  );
  return (
    <div className="grid grid-cols-1 gap-6">
      <PageHeader title="Collections" description="Hand-picked groups of products, like best sellers or a festival sale" actions={manage && newCollection} />
      <FlashNotice message={flashMessage(saved)} />
      <DataTable
        rows={collections}
        rowKey={(c) => c.id}
        rowHref={(c) => `/collections/${c.id}`}
        empty={
          <EmptyState action={manage && newCollection}>
            {manage ? "Create a collection, then add the products it should show." : "There are no collections yet."}
          </EmptyState>
        }
        columns={[
          { header: "Collection", cell: (c) => c.name },
          { header: "Slug", className: "max-sm:hidden", cell: (c) => <span className="text-ink-muted">{c.slug}</span> },
          { header: "Products", className: "text-right tabular-nums", cell: (c) => c.productCount },
          { header: "Status", cell: (c) => <StatusDot tone={c.isActive ? "success" : "idle"}>{c.isActive ? "Active" : "Inactive"}</StatusDot> },
        ]}
        footer={<span>{collections.length} {collections.length === 1 ? "collection" : "collections"}</span>}
      />
    </div>
  );
}
