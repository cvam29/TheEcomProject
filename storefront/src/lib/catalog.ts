import "server-only";
import { unstable_cache } from "next/cache";
import type { Client } from "openapi-fetch";
import { api, ApiError, clientIp } from "./api";
import type { components, paths } from "./schema";
import type { Variant } from "./variants";

export type Settings = { name: string; currency: string; flatShipping: number; freeShippingOver: number; paymentMethods: string[]; gstin: string | null };
export type Category = components["schemas"]["StoreCategory"];
export type Collection = components["schemas"]["StoreCollection"];
/** GET /store/attributes (untyped in the OpenAPI document). */
export type AttributeDef = { key: string; label: string; kind: string; options: string[] };
export type ProductItem = Omit<components["schemas"]["StoreProductItem"], "priceFrom" | "compareAtPrice" | "variantCount" | "attributes"> & {
  priceFrom: number | null;
  compareAtPrice: number | null;
  variantCount: number;
  attributes: Record<string, unknown>;
};
export type ProductPage = { items: ProductItem[]; total: number; page: number; pageSize: number };
/** GET /store/products/{slug} (untyped in the OpenAPI document). */
export type Product = {
  id: string;
  slug: string;
  name: string;
  description: string;
  images: string[];
  productType: string;
  category: { name: string; slug: string };
  attributes: { key: string; label: string; value: unknown }[];
  variants: Variant[];
};
export type ProductQuery = {
  category?: string;
  collection?: string;
  q?: string;
  sort?: string;
  page?: number;
  minPrice?: number;
  maxPrice?: number;
  /** Filterable attribute values by key, sent as attr[key]=value (repeated). */
  attrs: Record<string, string[]>;
};

export const PAGE_SIZE = 24;

/**
 * Catalog reads are cached for 60 seconds by their arguments (spec §6): Next's function-level data cache, not fetch's,
 * whose key would include X-Client-IP and give every shopper their own cache. The shopper's IP is read outside the
 * cache scope and is not part of the key, so a miss still sends the IP of the shopper who caused it.
 */
function cached<A extends unknown[], R>(name: string, load: (client: Client<paths>, ...args: A) => Promise<R>) {
  return async (...args: A): Promise<R> => {
    const client = api(await clientIp());
    return unstable_cache(() => load(client, ...args), ["catalog", name, JSON.stringify(args)], { revalidate: 60 })();
  };
}

/** The body of a 2xx answer, or an ApiError (a thrown fetch propagates as is). */
function ok<T>({ data, error, response }: { data?: unknown; error?: unknown; response: Response }): T {
  if (!response.ok) throw new ApiError(response.status, error);
  return data as T;
}

export const getSettings = cached("settings", async (c) => {
  const s = ok<components["schemas"]["StoreSettingsDto"]>(await c.GET("/store/settings"));
  return { ...s, flatShipping: Number(s.flatShipping), freeShippingOver: Number(s.freeShippingOver) } satisfies Settings;
});

export const getCategories = cached("categories", async (c) => ok<Category[]>(await c.GET("/store/categories")));

/** Active collections, ordered by name. */
export const getCollections = cached("collections", async (c) => ok<Collection[]>(await c.GET("/store/collections")));

export const getAttributes = cached("attributes", async (c, productType?: string) =>
  ok<AttributeDef[]>(await c.GET("/store/attributes", { params: { query: { productType } } })),
);

/** One page of products. Leave `sort` out with `collection` to get the collection's own order. */
export const getProducts = cached("products", async (c, q: ProductQuery) => {
  const { attrs, ...rest } = q;
  const query = { ...rest, pageSize: PAGE_SIZE } as Record<string, unknown>;
  for (const [key, values] of Object.entries(attrs)) query[`attr[${key}]`] = values; // not in the typed params
  const page = ok<components["schemas"]["PagedOfStoreProductItem"]>(
    await c.GET("/store/products", { params: { query: query as NonNullable<paths["/store/products"]["get"]["parameters"]["query"]> } }),
  );
  return {
    items: page.items.map((p) => ({
      ...p,
      priceFrom: p.priceFrom === null ? null : Number(p.priceFrom),
      compareAtPrice: p.compareAtPrice === null ? null : Number(p.compareAtPrice),
      variantCount: Number(p.variantCount),
      attributes: p.attributes as Record<string, unknown>,
    })),
    total: Number(page.total),
    page: Number(page.page),
    pageSize: Number(page.pageSize),
  } satisfies ProductPage;
});

/** The product, or null when there is no active product with this slug. */
export const getProduct = cached("product", async (c, slug: string) => {
  const res = await c.GET("/store/products/{slug}", { params: { path: { slug } } });
  if (res.response.status === 404) return null;
  const p = ok<Product>(res);
  return { ...p, variants: p.variants.map((v) => ({ ...v, price: Number(v.price), compareAtPrice: v.compareAtPrice === null ? null : Number(v.compareAtPrice) })) };
});
