"use server";

import { redirect } from "next/navigation";
import { api, formError } from "@/lib/api";
import type { FormState } from "@/components/action-form";
import { withFailure, withFlash } from "@/lib/flash";
import type { components } from "@/lib/schema";
import { chosenFiles, uploadImage } from "@/lib/upload";

const text = (form: FormData, k: string) => String(form.get(k) ?? "").trim() || null;

/** The request body; a chosen image is uploaded first, "Remove image" clears it, otherwise the current one stays. */
async function body(form: FormData): Promise<{ error: string } | { body: components["schemas"]["CollectionRequest"] }> {
  let imageUrl = form.has("removeImage") ? null : text(form, "imageUrl");
  const [file] = chosenFiles(form, "image");
  if (file) {
    const up = await uploadImage(file);
    if (!up.url) return { error: up.error ?? "Couldn't upload the image" };
    imageUrl = up.url;
  }
  return { body: { name: String(form.get("name") ?? ""), slug: text(form, "slug"), description: text(form, "description"), imageUrl, isActive: form.has("isActive") } };
}

export async function createCollection(_: FormState, form: FormData): Promise<FormState> {
  const b = await body(form);
  if ("error" in b) return b;
  const { data, response, error } = await api().POST("/admin/collections", { body: b.body });
  if (!data) return formError(error, response.status);
  redirect(withFlash(`/collections/${data.id}`, "collection-created")); // products are added next
}

export async function updateCollection(id: string, _: FormState, form: FormData): Promise<FormState> {
  const b = await body(form);
  if ("error" in b) return b;
  const { response, error } = await api().PUT("/admin/collections/{id}", { params: { path: { id } }, body: b.body });
  if (!response.ok) return formError(error, response.status);
  redirect(withFlash("/collections", "collection-saved"));
}

export async function deleteCollection(id: string): Promise<FormState> {
  const { response, error } = await api().DELETE("/admin/collections/{id}", { params: { path: { id } } });
  if (!response.ok) return formError(error, response.status);
  redirect(withFlash("/collections", "collection-deleted"));
}

/**
 * Add, remove and Move up / Move down on the collection's product list: each is a plain form posting the whole new
 * order (`ids`), so it works without JavaScript and saves at once. `q` keeps the product search open after an add.
 */
export async function setCollectionProducts(id: string, form: FormData) {
  const q = text(form, "q");
  const page = `/collections/${id}${q ? `?${new URLSearchParams({ q })}` : ""}`;
  const { response } = await api().PUT("/admin/collections/{id}/products", {
    params: { path: { id } },
    body: { productIds: form.getAll("ids").map(String) },
  });
  redirect(`${response.ok ? page : withFailure(page, response.status)}#products`);
}
