import "server-only";
import { api } from "@/lib/api";
import { getSettings } from "@/lib/store";
import { categoryRows, parentOptions } from "../categories/data";

/** Everything the product form offers to choose from, plus the store facts it depends on. */
export async function formOptions() {
  const [{ data: types = [] }, rows, { data: collections = [] }, settings] = await Promise.all([
    api().GET("/admin/product-types"),
    categoryRows(),
    api().GET("/admin/collections"),
    getSettings(),
  ]);
  return {
    types: types.map((t) => ({ id: t.id, name: t.name })),
    categories: parentOptions(rows),
    collections: collections.map((c) => ({ id: c.id, name: c.name })),
    gstRequired: !!settings?.gstin,
  };
}

export async function getTypeDetail(id: string) {
  return id ? ((await api().GET("/admin/product-types/{id}", { params: { path: { id } } })).data ?? null) : null;
}
