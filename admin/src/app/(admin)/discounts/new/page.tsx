import { requirePermission } from "@/lib/auth";
import { createDiscount } from "../actions";
import { DiscountForm } from "../discount-form";

// No <Suspense>: the page is in the first HTML and shows without JavaScript.
export default async function NewDiscountPage() {
  await requirePermission("discounts.manage");
  return <DiscountForm action={createDiscount} manage />;
}
