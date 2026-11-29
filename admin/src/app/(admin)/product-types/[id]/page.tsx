import Link from "next/link";
import { notFound } from "next/navigation";
import { Plus } from "lucide-react";
import { api } from "@/lib/api";
import { requirePermission } from "@/lib/auth";
import { failureMessage, flashMessage } from "@/lib/flash";
import { buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { FlashNotice, Notice } from "@/components/ui/notice";
import { MoveButtons } from "@/components/move-buttons";
import { deleteType, reorderAttributes, updateType } from "../actions";
import { getType } from "../data";
import { TypeForm } from "../type-form";

const head = "border-b border-line bg-tint px-5 py-2.5 text-xs font-medium whitespace-nowrap text-ink-muted";
const KINDS = { Text: "Text", Number: "Number", Select: "Select", Bool: "Yes or no" } as const;

// No <Suspense>: the page is in the first HTML and shows without JavaScript.
export default async function ProductTypePage({ params, searchParams }: PageProps<"/product-types/[id]">) {
  await requirePermission("settings.manage");
  const { id } = await params;
  const { saved, failed } = await searchParams;
  const failure = failureMessage(failed);
  const [type, { data: types = [] }] = await Promise.all([getType(id), api().GET("/admin/product-types")]);
  if (!type) notFound();
  const ids = type.attributes.map((a) => a.id);
  const addAttribute = (
    <Link href={`/product-types/${id}/attributes/new`} className={buttonVariants({ size: "sm" })}>
      <Plus aria-hidden strokeWidth={1.5} />
      Add attribute
    </Link>
  );
  return (
    <>
      <FlashNotice message={flashMessage(saved)} />
      <TypeForm
        action={updateType.bind(null, id)}
        onDelete={deleteType.bind(null, id)}
        type={{ name: type.name, productCount: Number(types.find((t) => t.id === id)?.productCount ?? 0) }}
        attributes={
          <Card title="Attributes" actions={<p className="text-[13px] text-ink-muted">Every product of this type gets these fields</p>} flush={type.attributes.length > 0}>
            {type.attributes.length === 0 ? (
              <>
                <p className="text-center text-ink-muted">No attributes yet. Add one for each field the products need.</p>
                <div className="flex justify-center">{addAttribute}</div>
              </>
            ) : (
              <>
                {failure && (
                  <div className="p-3 pb-0">
                    <Notice tone="danger">{failure}</Notice>
                  </div>
                )}
                <div className="overflow-x-auto">
                  <table className="w-full text-left">
                    <thead>
                      <tr>
                        {["Label", "Key", "Kind", "Storefront filter", "Shown to shoppers", "Order"].map((h) => (
                          <th key={h} scope="col" className={`${head} ${h === "Order" ? "text-right max-sm:px-2" : ""} ${["Key", "Storefront filter", "Shown to shoppers"].includes(h) ? "max-sm:hidden" : ""}`}>
                            {h}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {type.attributes.map((a, i) => (
                        <tr key={a.id} className="h-[52px] border-b border-line">
                          <td className="px-5 whitespace-nowrap max-sm:whitespace-normal">
                            <Link href={`/product-types/${id}/attributes/${a.id}`} className="rounded-sm font-medium">
                              {a.label}
                            </Link>
                          </td>
                          <td className="px-5 whitespace-nowrap text-ink-muted max-sm:hidden">{a.key}</td>
                          <td className="px-5 whitespace-nowrap">{KINDS[a.kind]}</td>
                          <td className="px-5 whitespace-nowrap max-sm:hidden">{a.isFilterable ? "Yes" : <span className="text-ink-muted">No</span>}</td>
                          <td className="px-5 whitespace-nowrap max-sm:hidden">{a.isPublic ? "Yes" : <span className="text-ink-muted">No</span>}</td>
                          <td className="px-2 sm:px-5">
                            <MoveButtons name={a.label} ids={ids} index={i} action={reorderAttributes.bind(null, id)} />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <div className="p-3">{addAttribute}</div>
              </>
            )}
          </Card>
        }
      />
    </>
  );
}
