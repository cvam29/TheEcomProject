import { requirePermission } from "@/lib/auth";
import { createCategory } from "../actions";
import { CategoryForm } from "../category-form";
import { categoryRows, parentOptions } from "../data";

// No <Suspense>: the page is in the first HTML and shows without JavaScript (the layout sets instant = false).
export default async function NewCategoryPage() {
  await requirePermission("categories.manage");
  return <CategoryForm action={createCategory} parents={parentOptions(await categoryRows())} />;
}
