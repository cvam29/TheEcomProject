import { notFound } from "next/navigation";
import { requirePermission } from "@/lib/auth";
import { createAttribute } from "../../../actions";
import { getType } from "../../../data";
import { AttributeForm } from "../../../attribute-form";

// No <Suspense>: the page is in the first HTML and shows without JavaScript (the layout sets instant = false).
export default async function NewAttributePage({ params }: PageProps<"/product-types/[id]/attributes/new">) {
  await requirePermission("settings.manage");
  const { id } = await params;
  const type = await getType(id);
  if (!type) notFound();
  return <AttributeForm action={createAttribute.bind(null, id)} type={type} />;
}
