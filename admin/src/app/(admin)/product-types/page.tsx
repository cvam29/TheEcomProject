import Link from "next/link";
import { Plus } from "lucide-react";
import { api } from "@/lib/api";
import { requirePermission } from "@/lib/auth";
import { flashMessage } from "@/lib/flash";
import { buttonVariants } from "@/components/ui/button";
import { DataTable } from "@/components/ui/data-table";
import { EmptyState } from "@/components/ui/empty-state";
import { FlashNotice } from "@/components/ui/notice";
import { PageHeader } from "@/components/ui/page-header";

// No <Suspense>: the page is in the first HTML and shows without JavaScript (the layout sets instant = false).
export default async function ProductTypesPage({ searchParams }: PageProps<"/product-types">) {
  await requirePermission("settings.manage");
  const { data: types = [] } = await api().GET("/admin/product-types");
  const { saved } = await searchParams;
  const newType = (
    <Link href="/product-types/new" className={buttonVariants({ variant: "primary" })}>
      <Plus aria-hidden strokeWidth={1.5} />
      New product type
    </Link>
  );
  return (
    <div className="grid gap-6">
      <PageHeader title="Product types" description="Each type decides which attributes its products have" actions={newType} />
      <FlashNotice message={flashMessage(saved)} />
      <DataTable
        rows={types}
        rowKey={(t) => t.id}
        rowHref={(t) => `/product-types/${t.id}`}
        empty={<EmptyState action={newType}>Add a product type, then give it the attributes its products need.</EmptyState>}
        columns={[
          { header: "Type", cell: (t) => t.name },
          { header: "Attributes", className: "text-right tabular-nums", cell: (t) => t.attributeCount },
          { header: "Products", className: "text-right tabular-nums", cell: (t) => t.productCount },
        ]}
        footer={<span>{types.length} {types.length === 1 ? "type" : "types"}</span>}
      />
    </div>
  );
}
