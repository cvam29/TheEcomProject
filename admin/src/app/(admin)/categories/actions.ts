"use server";

import { redirect } from "next/navigation";
import { api, formError } from "@/lib/api";
import type { FormState } from "@/components/action-form";
import { withFailure, withFlash } from "@/lib/flash";

const text = (form: FormData, k: string) => String(form.get(k) ?? "").trim() || null;
const body = (form: FormData) => ({
  name: String(form.get("name") ?? ""),
  slug: text(form, "slug"),
  parentId: text(form, "parentId"),
  description: text(form, "description"),
  imageUrl: text(form, "imageUrl"),
  isActive: form.has("isActive"),
});

export async function createCategory(_: FormState, form: FormData): Promise<FormState> {
  const { response, error } = await api().POST("/admin/categories", { body: body(form) });
  if (!response.ok) return formError(error, response.status);
  redirect(withFlash("/categories", "category-created"));
}

export async function updateCategory(id: string, _: FormState, form: FormData): Promise<FormState> {
  const { response, error } = await api().PUT("/admin/categories/{id}", { params: { path: { id } }, body: body(form) });
  if (!response.ok) return formError(error, response.status);
  redirect(withFlash("/categories", "category-saved"));
}

export async function deleteCategory(id: string): Promise<FormState> {
  const { response, error } = await api().DELETE("/admin/categories/{id}", { params: { path: { id } } });
  if (!response.ok) return formError(error, response.status);
  redirect(withFlash("/categories", "category-deleted"));
}

/** Move up / Move down: the form posts the siblings' ids in their new order. */
export async function reorderCategories(form: FormData) {
  const { response } = await api().POST("/admin/categories/reorder", { body: { ids: form.getAll("ids").map(String) } });
  redirect(response.ok ? "/categories" : withFailure("/categories", response.status));
}
