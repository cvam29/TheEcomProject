import Link from "next/link";
import { api } from "@/lib/api";
import { can, requirePermission } from "@/lib/auth";
import { failureMessage, flashMessage } from "@/lib/flash";
import { istDate } from "@/lib/utils";
import { Button, buttonVariants } from "@/components/ui/button";
import { DataTable } from "@/components/ui/data-table";
import { EmptyState } from "@/components/ui/empty-state";
import { FlashNotice, Notice } from "@/components/ui/notice";
import { PageHeader } from "@/components/ui/page-header";
import { StatusDot } from "@/components/ui/status-dot";
import { setReviewHidden } from "./actions";

const one = (v: string | string[] | undefined) => (typeof v === "string" ? v : "");

// No <Suspense>: the page is in the first HTML and shows without JavaScript.
export default async function ReviewsPage({ searchParams }: PageProps<"/reviews">) {
  const me = await requirePermission(["products.view", "products.manage"]);
  const manage = can(me, "products.manage"); // a hint: the API enforces
  const sp = await searchParams;
  const page = Math.max(1, Math.floor(Number(one(sp.page))) || 1);
  const { data } = await api().GET("/admin/reviews", { params: { query: { page } } });
  const rows = data?.items ?? [];
  const total = Number(data?.total ?? 0);
  const size = Number(data?.pageSize ?? 20);
  const first = (page - 1) * size + 1;
  const last = Math.min(page * size, total);
  const href = (p: number) => (p > 1 ? `/reviews?page=${p}` : "/reviews");
  const failure = failureMessage(sp.failed);

  return (
    <div className="grid grid-cols-1 gap-6">
      <PageHeader title="Reviews" description="What buyers say about products. Hide a review to take it off the product page" />
      <FlashNotice message={flashMessage(sp.saved)} />
      {failure && <Notice tone="danger">{failure}</Notice>}
      <DataTable
        rows={rows}
        rowKey={(r) => r.id}
        empty={<EmptyState>Reviews show here once buyers rate a delivered order.</EmptyState>}
        columns={[
          {
            header: "Product",
            cell: (r) => (
              <span className="grid">
                <span>{r.productName}</span>
                <span className="text-ink-muted" aria-label={`${Number(r.rating)} out of 5 stars`}>
                  {"★".repeat(Number(r.rating))}
                  {"☆".repeat(5 - Number(r.rating))}
                </span>
              </span>
            ),
          },
          { header: "Review", className: "max-md:hidden", cell: (r) => r.body ?? <span className="text-ink-muted">Stars only</span> },
          { header: "By", className: "max-sm:hidden", cell: (r) => r.name },
          { header: "Date", className: "max-md:hidden", cell: (r) => <span className="text-ink-muted">{istDate(r.createdAt)}</span> },
          { header: "Status", cell: (r) => (r.hidden ? <StatusDot tone="danger">Hidden</StatusDot> : <StatusDot>Shown</StatusDot>) },
          ...(manage
            ? [
                {
                  header: "Visibility",
                  className: "w-px text-right",
                  cell: (r: (typeof rows)[number]) => (
                    <form action={setReviewHidden}>
                      <input type="hidden" name="id" value={r.id} />
                      <input type="hidden" name="hide" value={r.hidden ? "" : "1"} />
                      <input type="hidden" name="page" value={page} />
                      <Button type="submit" size="sm">
                        {r.hidden ? "Unhide" : "Hide"}
                      </Button>
                    </form>
                  ),
                },
              ]
            : []),
        ]}
        footer={
          <>
            <span>{total === 0 ? "0 reviews" : `${first}–${last} of ${total}`}</span>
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
