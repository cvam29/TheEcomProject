"use server";

import { redirect } from "next/navigation";
import { api, formError, problemMessage } from "@/lib/api";
import type { FormState } from "@/components/action-form";
import { withFailure, withFlash } from "@/lib/flash";
import { chosenFiles, uploadImage } from "@/lib/upload";
import { MAX_FILES_PER_POST } from "@/lib/upload-limits";
import type { components } from "@/lib/schema";
import { blankVariant, droppedValues, type Draft, type ProductFormState, type ProductStatus, type TypeDetail, type VariantDraft } from "./draft";

const CONCURRENCY = "Someone else changed this stock since you opened it. Reload to see the latest.";

/**
 * The product form. `intent` comes from the button pressed: `add-variant`, `remove-variant:<i>`, `remove-image:<i>`,
 * `change-type` and `upload` re-render the form with the posted values (and do nothing else); anything else saves.
 * A chosen image file is uploaded on every submit, so without JavaScript "choose file, then save" works too.
 */
export async function saveProduct(id: string | null, _: ProductFormState, form: FormData): Promise<ProductFormState> {
  const intent = String(form.get("intent") ?? "save");
  const draft = parse(form);
  const errors: Record<string, string> = {};

  const files = chosenFiles(form, "file");
  if (files.length > MAX_FILES_PER_POST) errors.images = `Add up to ${MAX_FILES_PER_POST} images at a time.`;
  else
    for (const file of files) {
      const up = await uploadImage(file);
      if (up.url) draft.images.push(up.url);
      else errors.images = [errors.images, up.error].filter(Boolean).join(" ");
    }

  const [verb, arg] = intent.split(":");
  if (verb === "add-variant") draft.variants.push(blankVariant());
  if (verb === "remove-variant" && draft.variants.length > 1) draft.variants.splice(Number(arg), 1);
  if (verb === "remove-image") draft.images.splice(Number(arg), 1);

  const typeRes = draft.productTypeId ? await api().GET("/admin/product-types/{id}", { params: { path: { id: draft.productTypeId } } }) : null;
  const type = typeRes?.data ?? null;
  const again = { draft, type };
  // Without the type there is no attribute list to send, and a save would replace the product's attributes with none.
  // The posted values stay in the draft (as hidden inputs while no type is drawn), so a retry sends them.
  if (typeRes && !type)
    return { ...again, errors, error: "The product type couldn't be loaded, so nothing was saved. Your changes are still here: try again." };
  // Without JavaScript a new type and Save can arrive together. The form carries the type it was drawn for: if the
  // choice differs and the new type lacks values the old one had, show the warning first; the next Save confirms.
  const drawnFor = String(form.get("drawnForType") ?? "");
  if (verb === "save" && drawnFor && drawnFor !== draft.productTypeId && droppedValues(draft, type).length > 0)
    return { ...again, errors, error: "The product type changed. Check the values that will be dropped, then save again." };
  if (["add-variant", "remove-variant", "remove-image", "change-type", "upload"].includes(verb) || Object.keys(errors).length)
    return { ...again, errors };

  const body = request(draft, type, errors);
  if (!body) return { ...again, errors, error: "Check the highlighted fields." };
  const res = id
    ? await api().PUT("/admin/products/{id}", { params: { path: { id } }, body })
    : await api().POST("/admin/products", { body });
  if (!res.response.ok) return { ...again, ...problemState(res.error, res.response.status) };
  redirect(withFlash("/products", id ? "product-saved" : "product-created"));
}

export async function deleteProduct(id: string): Promise<FormState> {
  const { response, error } = await api().DELETE("/admin/products/{id}", { params: { path: { id } } });
  if (!response.ok) return formError(error, response.status);
  redirect(withFlash("/products", "product-deleted"));
}

/** The list's "Apply to selected": a plain form post (works without JavaScript). */
export async function bulkStatus(form: FormData) {
  const ids = form.getAll("ids").map(String);
  if (ids.length === 0) redirect(withFailure("/products", "none-selected"));
  const status = String(form.get("status")) as ProductStatus;
  const { response } = await api().POST("/admin/products/bulk-status", { body: { ids, status } });
  redirect(response.ok ? withFlash("/products", "products-updated") : withFailure("/products", response.status));
}

function parse(form: FormData): Draft {
  const s = (k: string) => String(form.get(k) ?? "");
  const attributes: Record<string, string> = {};
  for (const [k, v] of form.entries()) if (k.startsWith("attr.") && typeof v === "string") attributes[k.slice(5)] = v;
  let labels: Record<string, string> = {};
  try {
    labels = JSON.parse(s("labels") || "{}");
  } catch {}
  const rows = [...form.keys()].flatMap((k) => /^v\.(\d+)\.key$/.exec(k)?.[1] ?? []).map(Number).sort((a, b) => a - b);
  const variants: VariantDraft[] = rows.map((i) => {
    const v = (f: string) => s(`v.${i}.${f}`);
    return {
      key: v("key"),
      id: v("id"),
      version: v("version"),
      name: v("name"),
      sku: v("sku"),
      price: v("price"),
      compareAtPrice: v("compareAtPrice"),
      stock: v("stock"),
      lowStockThreshold: v("lowStockThreshold"),
      trackInventory: form.has(`v.${i}.track`),
      options: v("options") || "{}",
    };
  });
  return {
    productTypeId: s("productTypeId"),
    categoryId: s("categoryId"),
    name: s("name"),
    slug: s("slug"),
    description: s("description"),
    status: (s("status") || "Draft") as ProductStatus,
    attributes,
    labels,
    images: form.getAll("images").map(String),
    hsnCode: s("hsnCode"),
    gstRate: s("gstRate"),
    collectionIds: form.getAll("collectionIds").map(String),
    variants,
  };
}

type Body = components["schemas"]["ProductRequest"];

/** The API request, or null with `errors` filled when a value can't be sent (empty or non-numeric where a number goes). */
function request(d: Draft, type: TypeDetail | null, errors: Record<string, string>): Body | null {
  const num = (x: string, at: string, opts: { required?: string; int?: boolean } = {}) => {
    if (x.trim() === "") {
      if (opts.required) errors[at] = opts.required;
      return null;
    }
    const n = Number(x);
    if (!Number.isFinite(n) || (opts.int && !Number.isInteger(n))) errors[at] = opts.int ? "Enter a whole number" : "Enter a number";
    return n;
  };
  if (!d.productTypeId) errors.productTypeId = "Choose a product type";
  if (!d.categoryId) errors.categoryId = "Choose a category";

  // Only the chosen type's keys are sent: values for keys it lacks are dropped (the form warned).
  const attributes: Record<string, unknown> = {};
  for (const a of type?.attributes ?? []) {
    const raw = d.attributes[a.key]?.trim();
    if (!raw) continue;
    attributes[a.key] = a.kind === "Number" && Number.isFinite(Number(raw)) ? Number(raw) : a.kind === "Bool" ? raw === "true" : raw;
  }
  const variants = d.variants.map((v, i) => {
    const at = `variants[${i}]`;
    let options = {};
    try {
      options = JSON.parse(v.options);
    } catch {}
    return {
      id: v.id || null,
      sku: v.sku.trim(),
      name: v.name.trim() || null,
      options,
      price: num(v.price, `${at}.price`, { required: "Enter a price" }) ?? 0,
      compareAtPrice: num(v.compareAtPrice, `${at}.compareAtPrice`),
      stock: num(v.stock, `${at}.stock`, { int: true }) ?? 0,
      trackInventory: v.trackInventory,
      lowStockThreshold: num(v.lowStockThreshold, `${at}.lowStockThreshold`, { int: true }),
      version: v.version ? Number(v.version) : null,
    };
  });
  const gstRate = num(d.gstRate, "gstRate");
  if (Object.keys(errors).length) return null;
  return {
    productTypeId: d.productTypeId,
    categoryId: d.categoryId,
    name: d.name,
    slug: d.slug.trim() || null,
    description: d.description,
    status: d.status,
    attributes: attributes as Body["attributes"],
    images: d.images,
    hsnCode: d.hsnCode.trim() || null,
    gstRate,
    variants,
    collectionIds: d.collectionIds,
  };
}

/** API errors as form state: field errors (`variants[i].sku` included), a 409 `duplicate` on its field, `concurrency` as plain copy. */
function problemState(error: unknown, status: number): ProductFormState {
  if (status === 403) return { error: formError(error, status).error };
  const p = (error ?? {}) as { code?: string; field?: string; errors?: Record<string, string[]> };
  if (p.code === "concurrency") return { error: CONCURRENCY };
  if (p.code === "duplicate" && p.field) {
    const field = p.field === "sku" ? "variants" : p.field; // the API doesn't say which row; show it on the table
    return { error: "Check the highlighted fields.", errors: { [field]: problemMessage(error) } };
  }
  if (p.errors) {
    const errors = Object.fromEntries(Object.entries(p.errors).map(([k, v]) => [k, v.join(" ")]));
    return { error: "Check the highlighted fields.", errors };
  }
  return { error: problemMessage(error) };
}
