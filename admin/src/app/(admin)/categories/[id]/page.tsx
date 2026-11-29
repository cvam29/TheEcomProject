import { notFound } from "next/navigation";
import { requirePermission } from "@/lib/auth";
import { deleteCategory, updateCategory } from "../actions";
import { CategoryForm } from "../category-form";
import { categoryRows, parentOptions } from "../data";

// No <Suspense>: the page is in the first HTML and shows without JavaScript (the layout sets instant = false).
export default async function EditCategoryPage({ params }: PageProps<"/categories/[id]">) {
  await requirePermission("categories.manage");
  const { id } = await params;
  const rows = await categoryRows();
  const category = rows.find((r) => r.id === id);
  if (!category) notFound();
  return <CategoryForm action={updateCategory.bind(null, id)} onDelete={deleteCategory.bind(null, id)} parents={parentOptions(rows, id)} category={category} />;
}
