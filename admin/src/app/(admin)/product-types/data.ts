import "server-only";
import { api } from "@/lib/api";
import type { components } from "@/lib/schema";

export type ProductTypeDetail = components["schemas"]["TypeDetail"];

export async function getType(id: string) {
  return (await api().GET("/admin/product-types/{id}", { params: { path: { id } } })).data;
}
