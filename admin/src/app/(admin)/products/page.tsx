import Link from "next/link";
import { Package, Plus, Search } from "lucide-react";
import { api } from "@/lib/api";
import { can, requirePermission } from "@/lib/auth";
import { failureMessage, flashMessage } from "@/lib/flash";
import { getSettings } from "@/lib/store";
import { cn, money } from "@/lib/utils";
import { Button, buttonVariants } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { DataTable } from "@/components/ui/data-table";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { FlashNotice, Notice } from "@/components/ui/notice";
import { PageHeader } from "@/components/ui/page-header";
import { StatusDot } from "@/components/ui/status-dot";
import { bulkStatus } from "./actions";
import type { ProductStatus } from "./draft";

const STATUSES: ProductStatus[] = ["Active", "Draft", "Archived"];
const select = "h-[30px] rounded-lg border border-input bg-surface px-2 text-[13px] text-ink focus-visible:border-ink";

// No <Suspense>: the page is in the first HTML and shows without JavaScript.
export default async function ProductsPage({ searchParams }: PageProps<"/products">) {
  const me = await requirePermission(["products.view", "products.manage"]);
  const manage = can(me, "products.manage"); // a hint: the API enforces
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q : "";
  const status = STATUSES.find((s) => s === sp.status);
  const page = Math.max(1, Number(sp.page) || 1);
  const [{ data }, settings] = await Promise.all([
    api().GET("/admin/products", { params: { query: { q: q || undefined, status, page } } }),
    getSettings(),
  ]);
  if (!data) throw new Error("Could not load products");
  const total = Number(data.total), size = Number(data.pageSize);
  const pages = Math.ceil(total / size);
  const first = (page - 1) * size + 1;
  const pageHref = (n: number) => `/products?${new URLSearchParams({ ...(q && { q }), ...(status && { status }), page: String(n) })}`;
  const price = (min: number | string, max: number | string) =>
    Number(min) === Number(max) ? money(min, settings?.currency) : `from ${money(min, settings?.currency)}`;
  const failure = failureMessage(sp.failed);
  const filtered = !!(q || status);
  const newProduct = (
    <Link href="/products/new" className={buttonVariants({ variant: "primary" })}>
      <Plus aria-hidden strokeWidth={1.5} />
      New product
    </Link>
  );

  const table = (
    <DataTable
      rows={data.items}
      rowKey={(p) => p.id}
      empty={
        <EmptyState action={!filtered && manage && newProduct}>
          {filtered ? "No products match. Try another search." : manage ? "Add your first product to start selling." : "There are no products yet."}
        </EmptyState>
      }
      columns={[
        {
          header: "Product",
          cell: (p) => (
            <span className="flex items-center gap-3">
              {manage && <Checkbox name="ids" value={p.id} aria-label={`Select ${p.name}`} />}
              {p.image ? (
                // eslint-disable-next-line @next/next/no-img-element -- blob URLs of any size, shown as thumbnails
                <img src={p.image} alt="" className="size-8 shrink-0 rounded-lg border border-line object-cover" />
              ) : (
                <span aria-hidden className="grid size-8 shrink-0 place-items-center rounded-lg border border-line bg-canvas text-ink-muted">
                  <Package size={16} strokeWidth={1.5} />
                </span>
              )}
              <span className="min-w-0">
                <Link href={`/products/${p.id}`} className="block rounded-sm font-medium">
                  {p.name}
                </Link>
                <span className="block text-xs text-ink-muted">
                  {p.variantCount} {Number(p.variantCount) === 1 ? "variant" : "variants"}
                </span>
              </span>
            </span>
          ),
        },
        { header: "Type", className: "max-md:hidden", cell: (p) => <span className="text-ink-muted">{p.productTypeName}</span> },
        { header: "Category", className: "max-md:hidden", cell: (p) => p.categoryName },
        {
          header: "Status",
          cell: (p) => <StatusDot tone={p.status === "Active" ? "success" : "idle"}>{p.status}</StatusDot>,
        },
        { header: "Price", className: "text-right tabular-nums max-sm:hidden", cell: (p) => price(p.minPrice, p.maxPrice) },
        { header: "Stock", className: "text-right tabular-nums", cell: (p) => p.totalStock },
      ]}
      footer={
        <>
          {manage ? (
            <div className="flex flex-wrap items-center gap-2">
              <select name="status" aria-label="New status for the selected products" defaultValue="Archived" className={select}>
                {STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {s === "Archived" ? "Archive" : `Make ${s.toLowerCase()}`}
                  </option>
                ))}
              </select>
              <Button type="submit" size="sm">
                Apply to selected
              </Button>
            </div>
          ) : (
            <span />
          )}
          <div className="flex items-center gap-3">
            <span className="tabular-nums">
              {first}–{first + data.items.length - 1} of {total}
            </span>
            {pages > 1 && (
              <nav aria-label="Pages" className="flex gap-1.5">
                {page > 1 && (
                  <Link href={pageHref(page - 1)} className={buttonVariants({ size: "sm" })}>
                    Previous
                  </Link>
                )}
                {page < pages && (
                  <Link href={pageHref(page + 1)} className={buttonVariants({ size: "sm" })}>
                    Next
                  </Link>
                )}
              </nav>
            )}
          </div>
        </>
      }
    />
  );

  return (
    <div className="grid grid-cols-1 gap-6">
      <PageHeader title="Products" description="Everything the store sells" actions={manage && newProduct} />
      <FlashNotice message={flashMessage(sp.saved)} />
      {failure && <Notice tone="danger">{failure}</Notice>}
      <form role="search" className="flex flex-wrap gap-2">
        <label className="relative min-w-0 flex-1 basis-60">
          <span className="sr-only">Search products</span>
          <Search aria-hidden size={16} strokeWidth={1.5} className="absolute top-2.5 left-3 text-ink-muted" />
          <Input type="search" name="q" defaultValue={q} placeholder="Search by name or SKU" className="pl-9" />
        </label>
        <label>
          <span className="sr-only">Status</span>
          <select name="status" defaultValue={status ?? ""} className={cn(select, "h-9 px-2.5 text-sm")}>
            <option value="">All statuses</option>
            {STATUSES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </label>
        <Button type="submit">Search</Button>
      </form>
      {/* Row checkboxes and "Apply to selected" are one plain form post, so bulk status works without JavaScript. */}
      {manage && data.items.length > 0 ? <form action={bulkStatus} className="min-w-0">{table}</form> : table}
    </div>
  );
}
