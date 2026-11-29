import "server-only";
import { api } from "@/lib/api";
import type { components } from "@/lib/schema";

// The API's OpenAPI document has no response type for the type detail (it returns an anonymous object), so it is typed here.
export type ProductTypeDetail = {
  id: string;
  name: string;
  attributes: {
    id: string;
    key: string;
    label: string;
    kind: components["schemas"]["AttributeKind"];
    options: string[];
    isFilterable: boolean;
    isPublic: boolean;
    sortOrder: number;
  }[];
};

export async function getType(id: string) {
  const { data } = await api().GET("/admin/product-types/{id}", { params: { path: { id } } });
  return data as unknown as ProductTypeDetail | undefined;
}
