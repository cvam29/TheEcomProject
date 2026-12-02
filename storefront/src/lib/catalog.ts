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
export type ProductItem = Omit<components["schemas"]["StoreProductItem"], "priceFrom" | "compareAtPrice" | "variantCount" | "attributes" | "options"> & {
  priceFrom: number | null;
  compareAtPrice: number | null;
  variantCount: number;
  attributes: Record<string, unknown>;
  /** The options of the variant priceFrom comes from (the cheapest); {} without variants. */
  options: Record<string, string>;
};
/** GET /store/states: India's states and union territories by GST code. */
export type State = components["schemas"]["StateItem"];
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

/** The sorts /store/products takes, with the listing's words for them. */
export const SORTS = [
  ["newest", "Newest"],
  ["price_asc", "Price: low to high"],
  ["price_desc", "Price: high to low"],
  ["name", "Name"],
] as const;

/**
 * The listing's URL (`?category=…&goal=Muscle gain&minPrice=800`) as a query the API accepts: the first value of each
 * param, trimmed, empty ones ignored; attributes only for `filterKeys` (those /store/attributes offers), deduped. Anything
 * else is dropped, because the API answers 400 for an unknown attr key, an empty attr value or a bad sort. No `sort`
 * unless the URL has one, so a collection keeps its own order.
 */
export function parseProductQuery(searchParams: Record<string, string | string[] | undefined>, filterKeys: string[]): ProductQuery {
  const all = (key: string) => [searchParams[key] ?? []].flat().map((v) => v.trim());
  const one = (key: string) => all(key)[0] || undefined;
  // Only plain digits the API can bind (int page, decimal price): no sign, exponent or int32 overflow, which answer 400.
  // Prices are capped below 1e9 with at most 2 decimals, so String(n) never prints an exponent.
  const num = (key: string, pattern: RegExp) => {
    const raw = one(key);
    return raw && pattern.test(raw) ? Number(raw) : undefined;
  };
  const q: ProductQuery = { attrs: {} };
  for (const key of ["category", "collection", "q"] as const) if (one(key)) q[key] = one(key);
  const sort = one("sort");
  if (SORTS.some(([s]) => s === sort)) q.sort = sort;
  const page = num("page", /^\d{1,10}$/);
  if (page !== undefined && page >= 2 && page <= 2147483647) q.page = page;
  for (const key of ["minPrice", "maxPrice"] as const) {
    const n = num(key, /^\d{1,9}(\.\d{1,2})?$/);
    if (n !== undefined) q[key] = n;
  }
  for (const key of filterKeys) {
    const values = [...new Set(all(key).filter(Boolean))];
    if (values.length) q.attrs[key] = values;
  }
  return q;
}

/**
 * Catalog reads are cached for 60 seconds by their arguments (spec §6): Next's function-level data cache, not fetch's,
 * whose key would include X-Client-IP and give every shopper their own cache. The shopper's IP is read outside the
 * cache scope and is not part of the key, so a miss still sends the IP of the shopper who caused it.
 */
// ponytail: unbounded by design: keys include free text (q, category, attribute values), so entries are not capped. Fine on Vercel's data cache; a self-hosted fork should bound it (an LRU, or key only on known filter values).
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

export const getStates = cached("states", async (c) => ok<State[]>(await c.GET("/store/states")));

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
      options: (p.options ?? {}) as Record<string, string>,
    })),
    total: Number(page.total),
    page: Number(page.page),
    pageSize: Number(page.pageSize),
  } satisfies ProductPage;
});

/** A product slug as the API makes them: letters, digits, hyphens and underscores; nothing that can leave the path. */
export const isSlug = (slug: string) => /^[a-z0-9][a-z0-9_-]*$/i.test(slug);

/** The product, or null when there is no active product with this slug. */
export const getProduct = cached("product", async (c, slug: string) => {
  if (!isSlug(slug)) return null; // "." and ".." would be resolved as dot segments into another API route
  const res = await c.GET("/store/products/{slug}", { params: { path: { slug } } });
  if (res.response.status === 404) return null;
  const p = ok<Product>(res);
  return { ...p, variants: p.variants.map((v) => ({ ...v, price: Number(v.price), compareAtPrice: v.compareAtPrice === null ? null : Number(v.compareAtPrice) })) };
});

export type Review = { id: string; name: string; rating: number; body: string | null; createdAt: string };
export type ProductReviews = { average: number; count: number; items: Review[] };

/**
 * The product's newest visible reviews, or null when there is no active product with this slug. Not cached, so a
 * buyer sees their review as soon as they post it.
 * shortcut: first page only (20); add paging when a product gets more reviews than that.
 */
export async function getReviews(slug: string): Promise<ProductReviews | null> {
  if (!isSlug(slug)) return null;
  const res = await api(await clientIp()).GET("/store/products/{slug}/reviews", { params: { path: { slug } } });
  if (res.response.status === 404) return null;
  const r = ok<components["schemas"]["ProductReviews"]>(res);
  return {
    average: Number(r.average),
    count: Number(r.count),
    items: r.reviews.items.map((i) => ({ id: i.id, name: i.name, rating: Number(i.rating), body: i.body ?? null, createdAt: i.createdAt })),
  };
}
