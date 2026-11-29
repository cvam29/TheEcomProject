"use client";

import { useActionState, useRef, useState, type ComponentProps, type ReactNode } from "react";
import Link from "next/link";
import { ImagePlus, Plus, X } from "lucide-react";
import { ActionForm, type FormState } from "@/components/action-form";
import { DeleteCard } from "@/components/delete-card";
import { RichTextField, RichTextView } from "@/components/rich-text";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Field, SelectField } from "@/components/ui/field";
import { FormPage } from "@/components/ui/form-page";
import { Input } from "@/components/ui/input";
import { Notice } from "@/components/ui/notice";
import { cn } from "@/lib/utils";
import { IMAGE_TYPES, MAX_FILES_PER_POST, MAX_IMAGE_BYTES } from "@/lib/upload-limits";
import { droppedValues, GST_RATES, type Draft, type ProductFormState, type TypeDetail } from "./draft";

type Props = {
  action: (s: ProductFormState, f: FormData) => Promise<ProductFormState>;
  onDelete?: (s: FormState) => Promise<FormState>;
  /** Without products.manage the form is shown read-only, with no Save or Delete. */
  manage: boolean;
  title: string;
  initial: Draft;
  type: TypeDetail | null;
  types: { id: string; name: string }[];
  categories: { id: string; label: string }[];
  collections: { id: string; name: string }[];
  /** The store has a GSTIN, so HSN code and GST rate are required (the API decides; this only sets the copy). */
  gstRequired: boolean;
};

const STATUS_HELP = "Only active products show in the storefront";
const VARIANT_COLS = ["Name", "SKU", "Price", "Compare-at price", "Track stock", "Stock", "Low stock at"] as const;
const head = "border-b border-line bg-tint px-2 py-2.5 align-bottom text-xs leading-4 font-medium text-ink-muted first:pl-5";

/**
 * Create/edit a product (spec 7.3, mock-up #products/edit). Every control posts the whole form: "Add variant", the
 * remove buttons, a new product type and a chosen image submit with an `intent`, and the Server Action re-renders the
 * form with the posted values. Without JavaScript the type and the file input get their own submit buttons.
 */
export function ProductForm({ action, onDelete, manage, title, initial, type: initialType, types, categories, collections, gstRequired }: Props) {
  const [state, formAction, pending] = useActionState(action, {});
  const [intent, setIntent] = useState("save");
  const [fileKey, setFileKey] = useState(0);
  const [fileError, setFileError] = useState("");
  const changeType = useRef<HTMLButtonElement>(null);
  const upload = useRef<HTMLButtonElement>(null);
  const d = state.draft ?? initial;
  const type = state.draft ? (state.type ?? null) : initialType;
  const errors = state.errors ?? {};
  const err = (k: string) => errors[k];
  const saving = pending && intent === "save";
  const labels = { ...d.labels, ...Object.fromEntries(type?.attributes.map((a) => [a.key, a.label]) ?? []) };
  const dropped = droppedValues(d, type);
  const fieldsFor = new Set(type?.attributes.map((a) => a.key));
  const intentButton = (value: string) => ({ type: "submit" as const, name: "intent", value, formNoValidate: true });
  const isNew = !onDelete;
  // A product may hold a rate this list lacks (set another way): keep it as an option, so saving never rewrites it.
  const gstRates = d.gstRate && !GST_RATES.includes(Number(d.gstRate)) ? [...GST_RATES, Number(d.gstRate)].sort((a, b) => a - b) : GST_RATES;

  return (
    <div className="grid grid-cols-1 gap-6">
      <ActionForm action={formAction} onData={(f) => {
        setIntent(String(f.get("intent") ?? "save"));
        setFileError(""); // a refused pick's message is about the last pick, not this post
        setFileKey((k) => k + 1); // the chosen files went with this post (or were refused): start the input empty
      }}>
        <input type="hidden" name="drawnForType" value={d.productTypeId} />
        <input type="hidden" name="labels" value={JSON.stringify(labels)} />
        {Object.entries(d.attributes)
          .filter(([k, v]) => !fieldsFor.has(k) && v !== "")
          .map(([k, v]) => (
            <input key={k} type="hidden" name={`attr.${k}`} value={v} />
          ))}
        <fieldset disabled={!manage} className="contents">
          <FormPage
            back={{ href: "/products", label: "Products" }}
            title={title}
            actions={
              manage && (
                <>
                  <Link href="/products" className={buttonVariants({ variant: "secondary" })}>
                    Cancel
                  </Link>
                  <Button type="submit" variant="primary" pending={saving} pendingLabel={isNew ? "Creating…" : "Saving…"}>
                    {isNew ? "Create product" : "Save changes"}
                  </Button>
                </>
              )
            }
            side={
              <>
                <Card>
                  <SelectField label="Status" name="status" defaultValue={d.status} help={STATUS_HELP}>
                    <option value="Draft">Draft</option>
                    <option value="Active">Active</option>
                    <option value="Archived">Archived</option>
                  </SelectField>
                  <div className="grid gap-2">
                    <SelectField
                      key={`type-${d.productTypeId}`}
                      label="Product type"
                      name="productTypeId"
                      defaultValue={d.productTypeId}
                      help="Decides which attributes this product has"
                      error={err("productTypeId")}
                      onChange={() => changeType.current?.click()} // a click, so engines without SubmitEvent.submitter still send the intent
                    >
                      {!d.productTypeId && <option value="">Choose a type</option>}
                      {types.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.name}
                        </option>
                      ))}
                    </SelectField>
                    <noscript>
                      <Button {...intentButton("change-type")} size="sm">
                        Change type
                      </Button>
                    </noscript>
                  </div>
                  <SelectField label="Category" name="categoryId" defaultValue={d.categoryId} error={err("categoryId")}>
                    {!d.categoryId && <option value="">Choose a category</option>}
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.label}
                      </option>
                    ))}
                  </SelectField>
                </Card>
                <Card title="Tax">
                  <div className="grid grid-cols-2 gap-4">
                    <Field
                      label="HSN code"
                      name="hsnCode"
                      defaultValue={d.hsnCode}
                      inputMode="numeric"
                      maxLength={8}
                      error={err("hsnCode")}
                    />
                    <SelectField label="GST rate" name="gstRate" defaultValue={d.gstRate} error={err("gstRate")}>
                      {(!gstRequired || !d.gstRate) && <option value="">{gstRequired ? "Choose" : "None"}</option>}
                      {gstRates.map((r) => (
                        <option key={r} value={r}>
                          {r}%
                        </option>
                      ))}
                    </SelectField>
                  </div>
                  <p className="text-[13px] text-ink-muted">
                    Printed on tax invoices. Prices already include GST.
                    {gstRequired && " Both are required because the store is GST-registered."}
                  </p>
                </Card>
                <Card title="Collections">
                  {collections.length === 0 ? (
                    <p className="text-[13px] text-ink-muted">No collections yet.</p>
                  ) : (
                    <div className="grid gap-3">
                      {collections.map((c) => (
                        <Checkbox key={c.id} label={c.name} name="collectionIds" value={c.id} defaultChecked={d.collectionIds.includes(c.id)} />
                      ))}
                    </div>
                  )}
                  {err("collectionIds") && <p className="text-[13px] text-danger">{err("collectionIds")}</p>}
                </Card>
              </>
            }
          >
            {state.error && <Notice tone="danger">{state.error}</Notice>}
            <Card title="Details">
              <Field label="Name" name="name" defaultValue={d.name} required maxLength={200} error={err("name")} />
              <Field
                label="Slug"
                name="slug"
                defaultValue={d.slug}
                maxLength={200}
                help="The last part of the product's web address. Leave blank to use the name."
                error={err("slug")}
              />
              {manage ? (
                <RichTextField
                  label="Description"
                  name="description"
                  defaultValue={d.description}
                  help="Bold, italic, headings, lists and links are kept. Anything else is removed when you save."
                />
              ) : (
                <div className="space-y-1.5">
                  <p className="text-[13px] font-medium">Description</p>
                  <RichTextView html={d.description} />
                </div>
              )}
            </Card>

            <Card title="Images" actions={<p className="text-[13px] text-ink-muted">The first image is the main one</p>}>
              {d.images.length > 0 && (
                <ul className="flex flex-wrap gap-3">
                  {d.images.map((url, i) => (
                    <li key={url + i} className="relative">
                      <input type="hidden" name="images" value={url} />
                      {/* eslint-disable-next-line @next/next/no-img-element -- blob URLs of any size, shown as thumbnails */}
                      <img src={url} alt={`Product image ${i + 1}`} className="size-20 rounded-lg border border-line object-cover" />
                      {manage && (
                        <button
                          {...intentButton(`remove-image:${i}`)}
                          aria-label={`Remove image ${i + 1}`}
                          title="Remove"
                          className="absolute -top-2 -right-2 grid size-6 place-items-center rounded-full border border-line-strong bg-surface text-ink-muted shadow-lift hover:text-ink"
                        >
                          <X aria-hidden size={14} strokeWidth={1.5} />
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
              )}
              {manage && (
                <div className="grid gap-2 rounded-lg border border-dashed border-line-strong px-4 py-5">
                  <label htmlFor="product-images" className="flex items-center gap-2 font-medium">
                    <ImagePlus aria-hidden size={16} strokeWidth={1.5} className="text-ink-muted" />
                    Add images
                  </label>
                  <input
                    key={`${fileKey}:${d.images.join("|")}`} // emptied after every post, so a refused file can't stay and fail later saves
                    id="product-images"
                    type="file"
                    name="file"
                    multiple
                    accept="image/jpeg,image/png,image/webp"
                    aria-describedby="product-images-help"
                    onChange={(e) => {
                      const input = e.currentTarget;
                      const files = [...(input.files ?? [])];
                      if (!files.length) return;
                      const bad = files.length > MAX_FILES_PER_POST ? `Add up to ${MAX_FILES_PER_POST} images at a time.` : files.map((f) => (!IMAGE_TYPES.includes(f.type) ? `${f.name} isn't a JPEG, PNG or WebP image.` : f.size > MAX_IMAGE_BYTES ? `${f.name} is over 5 MB.` : "")).find(Boolean);
                      setFileError(bad ?? "");
                      if (bad) input.value = ""; // a refused pick must not stay in the form
                      else upload.current?.click();
                    }}
                    className="text-[13px] text-ink-muted file:mr-3 file:h-[30px] file:rounded-lg file:border file:border-line-strong file:bg-surface file:px-2.5 file:font-medium file:text-ink"
                  />
                  <p id="product-images-help" className="text-[13px] text-ink-muted">
                    JPEG, PNG or WebP, up to 5 MB each, five at a time.
                  </p>
                  <noscript>
                    <Button {...intentButton("upload")} size="sm">
                      Upload
                    </Button>
                  </noscript>
                </div>
              )}
              {(fileError || err("images")) && (
                <p role="alert" className="text-[13px] text-danger">
                  {fileError || err("images")}
                </p>
              )}
            </Card>

            <Card title="Attributes" actions={type && <p className="text-[13px] text-ink-muted">From the {type.name} type</p>}>
              {dropped.length > 0 && (
                <Notice>
                  Saving drops these values, because the {type?.name ?? "new"} type doesn&apos;t have them:{" "}
                  {dropped.map((x) => `${x.label} (${x.value})`).join(", ")}. Save to drop them, or change the type back to keep them.
                </Notice>
              )}
              {err("attributes") && <Notice tone="danger">{err("attributes")}</Notice>}
              {!type ? (
                <p className="text-ink-muted">Choose a product type to see its attributes.</p>
              ) : type.attributes.length === 0 ? (
                <p className="text-ink-muted">The {type.name} type has no attributes.</p>
              ) : (
                <div className="grid gap-4 sm:grid-cols-2">
                  {type.attributes.map((a) => {
                    const key = `${type.id}:${a.key}`; // a new type remounts its fields with the draft's values
                    const common = { label: a.label, name: `attr.${a.key}`, defaultValue: d.attributes[a.key] ?? "" };
                    if (a.kind === "Select" || a.kind === "Bool")
                      return (
                        <SelectField key={key} {...common}>
                          <option value="">Not set</option>
                          {(a.kind === "Bool" ? ["true", "false"] : a.options).map((o) => (
                            <option key={o} value={o}>
                              {a.kind === "Bool" ? (o === "true" ? "Yes" : "No") : o}
                            </option>
                          ))}
                        </SelectField>
                      );
                    return a.kind === "Number" ? <Field key={key} {...common} type="number" step="any" /> : <Field key={key} {...common} />;
                  })}
                </div>
              )}
            </Card>

            <Card title="Variants" actions={<p className="text-[13px] text-ink-muted">Every product has at least one. Untick Track stock for made-to-order items: their stock count is ignored</p>} flush>
              {err("variants") && (
                <div className="px-5 pt-4">
                  <Notice tone="danger">{err("variants")}</Notice>
                </div>
              )}
              <div className="relative overflow-x-auto">{/* relative: holds the sr-only header inside the scroll box */}
                <table className="w-full text-left">
                  <thead>
                    <tr>
                      {VARIANT_COLS.map((c) => (
                        <th key={c} scope="col" className={head}>
                          {c}
                        </th>
                      ))}
                      {manage && (
                        <th scope="col" className={cn(head, "pr-5")}>
                          <span className="sr-only">Remove</span>
                        </th>
                      )}
                    </tr>
                  </thead>
                  <tbody>
                    {d.variants.map((v, i) => {
                      const n = i + 1;
                      const cell = (f: keyof typeof v, col: string, props: ComponentProps<"input"> & { error?: string } = {}) => (
                        <VariantCell name={`v.${i}.${f}`} label={`Variant ${n} ${col}`} defaultValue={String(v[f])} error={err(`variants[${i}].${f}`)} {...props} />
                      );
                      return (
                        <tr key={v.key} className="border-b border-line align-top last:border-b-0">
                          <td className="py-2.5 pr-2 pl-5">
                            {(["key", "id", "version", "options"] as const).map((f) => (
                              <input key={f} type="hidden" name={`v.${i}.${f}`} value={v[f]} />
                            ))}
                            {cell("name", "name", { className: "min-w-28", maxLength: 200 })}
                          </td>
                          <td className="px-2 py-2.5">{cell("sku", "SKU", { className: "min-w-28", required: true, maxLength: 100 })}</td>
                          <td className="px-2 py-2.5">{cell("price", "price", { className: "w-20", inputMode: "decimal", required: true })}</td>
                          <td className="px-2 py-2.5">{cell("compareAtPrice", "compare-at price", { className: "w-20", inputMode: "decimal" })}</td>
                          <td className="px-2 py-2.5 text-center">
                            <span className="flex h-9 items-center justify-center">
                              <Checkbox name={`v.${i}.track`} aria-label={`Variant ${n} track stock`} defaultChecked={v.trackInventory} />
                            </span>
                          </td>
                          <td className="px-2 py-2.5">{cell("stock", "stock", { className: "w-16", inputMode: "numeric" })}</td>
                          <td className="px-2 py-2.5">{cell("lowStockThreshold", "low stock at", { className: "w-16", inputMode: "numeric" })}</td>
                          {manage && (
                            <td className="py-2.5 pr-5 pl-2">
                              <Button
                                {...intentButton(`remove-variant:${i}`)}
                                variant="ghost"
                                size="sm"
                                aria-label={`Remove variant ${n}`}
                                title="Remove"
                                disabled={d.variants.length === 1}
                                className="h-9"
                              >
                                <X aria-hidden strokeWidth={1.5} />
                              </Button>
                            </td>
                          )}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              {manage && (
                <div className="border-t border-line p-3">
                  <Button {...intentButton("add-variant")} size="sm" pending={pending && intent === "add-variant"} pendingLabel="Adding…">
                    <Plus aria-hidden strokeWidth={1.5} />
                    Add variant
                  </Button>
                </div>
              )}
            </Card>
          </FormPage>
        </fieldset>
        {/* For the JavaScript path: the type select and the file input submit through these. They come after Save, so
            Enter in a field still saves (the first submit button is the default). */}
        <button ref={changeType} hidden {...intentButton("change-type")} tabIndex={-1} />
        <button ref={upload} hidden {...intentButton("upload")} tabIndex={-1} />
      </ActionForm>
      {manage && onDelete && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
          <DeleteCard action={onDelete} label="Delete product" help="Its variants and images go with it." />
        </div>
      )}
    </div>
  );
}

/** One input of the variants table, labelled for screen readers, with its row's error under it. */
function VariantCell({ label, error, className, ...props }: ComponentProps<"input"> & { label: string; error?: string }): ReactNode {
  const id = props.name!.replace(/\./g, "-");
  return (
    <>
      <Input id={id} aria-label={label} aria-invalid={error ? true : undefined} aria-describedby={error ? `${id}-error` : undefined} className={className} {...props} />
      {error && (
        <p id={`${id}-error`} className="mt-1 max-w-48 text-xs whitespace-normal text-danger">
          {error}
        </p>
      )}
    </>
  );
}
