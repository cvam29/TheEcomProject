import { requirePermission } from "@/lib/auth";
import { saveProduct } from "../actions";
import { formOptions } from "../data";
import { newDraft } from "../draft";
import { ProductForm } from "../product-form";

// No <Suspense>: the page is in the first HTML and shows without JavaScript.
export default async function NewProductPage() {
  await requirePermission("products.manage");
  return <ProductForm action={saveProduct.bind(null, null)} manage title="New product" initial={newDraft()} type={null} {...await formOptions()} />;
}
