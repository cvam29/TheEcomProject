import { requirePermission } from "@/lib/auth";
import { createType } from "../actions";
import { TypeForm } from "../type-form";

// No <Suspense>: the page is in the first HTML and shows without JavaScript (the layout sets instant = false).
export default async function NewProductTypePage() {
  await requirePermission("settings.manage");
  return <TypeForm action={createType} />;
}
