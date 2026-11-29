import { requirePermission } from "@/lib/auth";
import { createCollection } from "../actions";
import { CollectionForm } from "../collection-form";

// No <Suspense>: the page is in the first HTML and shows without JavaScript.
export default async function NewCollectionPage() {
  await requirePermission("products.manage");
  return <CollectionForm action={createCollection} manage />;
}
