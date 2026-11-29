"use server";

import { redirect } from "next/navigation";
import { api, formError } from "@/lib/api";
import type { FormState } from "@/components/action-form";
import { withFailure, withFlash } from "@/lib/flash";
import type { components } from "@/lib/schema";

const name = (form: FormData) => ({ name: String(form.get("name") ?? "") });

export async function createType(_: FormState, form: FormData): Promise<FormState> {
  const { data, response, error } = await api().POST("/admin/product-types", { body: name(form) });
  if (!response.ok) return formError(error, response.status);
  redirect(withFlash(`/product-types/${(data as unknown as { id: string }).id}`, "type-created")); // attributes are added next
}

export async function updateType(id: string, _: FormState, form: FormData): Promise<FormState> {
  const { response, error } = await api().PUT("/admin/product-types/{id}", { params: { path: { id } }, body: name(form) });
  if (!response.ok) return formError(error, response.status);
  redirect(withFlash("/product-types", "type-saved"));
}

export async function deleteType(id: string): Promise<FormState> {
  const { response, error } = await api().DELETE("/admin/product-types/{id}", { params: { path: { id } } });
  if (!response.ok) return formError(error, response.status);
  redirect(withFlash("/product-types", "type-deleted"));
}

const attribute = (form: FormData) => ({
  key: String(form.get("key") ?? "").trim(),
  label: String(form.get("label") ?? ""),
  kind: String(form.get("kind") ?? "Text") as components["schemas"]["AttributeKind"],
  options: String(form.get("options") ?? "").split(/\r?\n/).map((o) => o.trim()).filter(Boolean),
  isFilterable: form.has("isFilterable"),
  isPublic: form.has("isPublic"),
});

export async function createAttribute(typeId: string, _: FormState, form: FormData): Promise<FormState> {
  const { response, error } = await api().POST("/admin/product-types/{id}/attributes", { params: { path: { id: typeId } }, body: attribute(form) });
  if (!response.ok) return formError(error, response.status);
  redirect(withFlash(`/product-types/${typeId}`, "attribute-created"));
}

export async function updateAttribute(typeId: string, attrId: string, _: FormState, form: FormData): Promise<FormState> {
  const { response, error } = await api().PUT("/admin/product-types/{id}/attributes/{attrId}", {
    params: { path: { id: typeId, attrId } },
    body: attribute(form),
  });
  if (!response.ok) return formError(error, response.status);
  redirect(withFlash(`/product-types/${typeId}`, "attribute-saved"));
}

export async function deleteAttribute(typeId: string, attrId: string): Promise<FormState> {
  const { response, error } = await api().DELETE("/admin/product-types/{id}/attributes/{attrId}", { params: { path: { id: typeId, attrId } } });
  if (!response.ok) return formError(error, response.status);
  redirect(withFlash(`/product-types/${typeId}`, "attribute-deleted"));
}

/** Move up / Move down on the attribute list: the form posts the attributes' ids in their new order. */
export async function reorderAttributes(typeId: string, form: FormData) {
  const { response } = await api().POST("/admin/product-types/{id}/attributes/reorder", {
    params: { path: { id: typeId } },
    body: { ids: form.getAll("ids").map(String) },
  });
  redirect(response.ok ? `/product-types/${typeId}` : withFailure(`/product-types/${typeId}`, response.status));
}
