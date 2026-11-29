import { notFound } from "next/navigation";
import { api } from "@/lib/api";
import { can, requirePermission } from "@/lib/auth";
import { istInputDate } from "@/lib/utils";
import { DeleteCard } from "@/components/delete-card";
import { deleteDiscount, updateDiscount } from "../actions";
import { DiscountForm } from "../discount-form";

// No <Suspense>: the page is in the first HTML and shows without JavaScript.
export default async function DiscountPage({ params }: PageProps<"/discounts/[id]">) {
  const me = await requirePermission(["discounts.view", "discounts.manage"]);
  const manage = can(me, "discounts.manage");
  const { id } = await params;
  const { data: d } = await api().GET("/admin/discounts/{id}", { params: { path: { id } } });
  if (!d) notFound();
  const n = (v: number | string | null) => (v === null ? null : Number(v));
  return (
    <div className="grid grid-cols-1 gap-6">
      <DiscountForm
        action={updateDiscount.bind(null, id)}
        manage={manage}
        discount={{
          code: d.code,
          type: d.type,
          value: Number(d.value),
          minSubtotal: n(d.minSubtotal),
          maxUses: n(d.maxUses),
          usedCount: Number(d.usedCount),
          startsAt: d.startsAt && istInputDate(d.startsAt),
          endsAt: d.endsAt && istInputDate(d.endsAt),
          isActive: d.isActive,
        }}
      />
      {manage && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
          <DeleteCard action={deleteDiscount.bind(null, id)} label="Delete discount" help="Orders that already used it keep their discount. A used code can only be deactivated." />
        </div>
      )}
    </div>
  );
}
