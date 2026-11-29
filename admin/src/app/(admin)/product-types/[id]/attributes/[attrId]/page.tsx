import { notFound } from "next/navigation";
import { requirePermission } from "@/lib/auth";
import { deleteAttribute, updateAttribute } from "../../../actions";
import { getType } from "../../../data";
import { AttributeForm } from "../../../attribute-form";

// No <Suspense>: the page is in the first HTML and shows without JavaScript (the layout sets instant = false).
export default async function EditAttributePage({ params }: PageProps<"/product-types/[id]/attributes/[attrId]">) {
  await requirePermission("settings.manage");
  const { id, attrId } = await params;
  const type = await getType(id);
  const attribute = type?.attributes.find((a) => a.id === attrId);
  if (!type || !attribute) notFound();
  return (
    <AttributeForm action={updateAttribute.bind(null, id, attrId)} onDelete={deleteAttribute.bind(null, id, attrId)} type={type} attribute={attribute} />
  );
}
