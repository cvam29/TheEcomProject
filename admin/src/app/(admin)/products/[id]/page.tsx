import { notFound } from "next/navigation";
import { api } from "@/lib/api";
import { can, requirePermission } from "@/lib/auth";
import { deleteProduct, saveProduct } from "../actions";
import { formOptions, getTypeDetail } from "../data";
import { draftOf } from "../draft";
import { ProductForm } from "../product-form";

// No <Suspense>: the page is in the first HTML and shows without JavaScript.
export default async function EditProductPage({ params }: PageProps<"/products/[id]">) {
  const me = await requirePermission(["products.view", "products.manage"]);
  const { id } = await params;
  const { data: product } = await api().GET("/admin/products/{id}", { params: { path: { id } } });
  if (!product) notFound();
  const [type, options] = await Promise.all([getTypeDetail(product.productTypeId), formOptions()]);
  return (
    <ProductForm
      action={saveProduct.bind(null, id)}
      onDelete={deleteProduct.bind(null, id)}
      manage={can(me, "products.manage")}
      title={product.name}
      initial={draftOf(product)}
      type={type}
      {...options}
    />
  );
}
