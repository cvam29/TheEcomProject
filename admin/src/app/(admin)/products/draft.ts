import type { components } from "@/lib/schema";

// The product form's values, as strings the way inputs hold them. The page builds one from the API's product, the
// Server Action parses one back from the posted form, and a non-save intent (add variant, change type, upload) returns
// it so the form re-renders with what was posted, with or without JavaScript.

export type ProductDetail = components["schemas"]["ProductDetail"];
export type TypeDetail = components["schemas"]["TypeDetail"];
export type ProductStatus = components["schemas"]["ProductStatus"];

export type VariantDraft = {
  /** Stable row key: the variant id, or a fresh one for a new row. */
  key: string;
  id: string;
  version: string;
  name: string;
  sku: string;
  price: string;
  compareAtPrice: string;
  stock: string;
  lowStockThreshold: string;
  trackInventory: boolean;
  /** The variant's options as JSON; kept as they are (the table doesn't edit them). */
  options: string;
};

export type Draft = {
  productTypeId: string;
  categoryId: string;
  name: string;
  slug: string;
  description: string;
  status: ProductStatus;
  /** Attribute values by key, including values of keys the chosen type lacks (kept until saved, so changing back restores them). */
  attributes: Record<string, string>;
  /** Labels of every attribute key seen, so a type-change warning can name what it drops. */
  labels: Record<string, string>;
  images: string[];
  hsnCode: string;
  gstRate: string;
  collectionIds: string[];
  variants: VariantDraft[];
};

export type ProductFormState = {
  error?: string;
  /** Field errors by API field name: `name`, `hsnCode`, `attributes`, `variants[1].sku`, … */
  errors?: Record<string, string>;
  draft?: Draft;
  type?: TypeDetail | null;
};

// ponytail: mirrors the API's default Tax:GstRates (0,5,18,40); the API validates. Expose the configured list if a fork changes it.
export const GST_RATES = [0, 5, 18, 40];

const str = (v: unknown) => (v === null || v === undefined ? "" : String(v));

export const blankVariant = (): VariantDraft => ({
  key: crypto.randomUUID(),
  id: "",
  version: "",
  name: "",
  sku: "",
  price: "",
  compareAtPrice: "",
  stock: "0",
  lowStockThreshold: "5",
  trackInventory: true,
  options: "{}",
});

export const newDraft = (productTypeId = ""): Draft => ({
  productTypeId,
  categoryId: "",
  name: "",
  slug: "",
  description: "",
  status: "Draft",
  attributes: {},
  labels: {},
  images: [],
  hsnCode: "",
  gstRate: "",
  collectionIds: [],
  variants: [blankVariant()],
});

export const draftOf = (p: ProductDetail): Draft => ({
  productTypeId: p.productTypeId,
  categoryId: p.categoryId,
  name: p.name,
  slug: p.slug,
  description: p.description,
  status: p.status,
  attributes: Object.fromEntries(Object.entries(p.attributes ?? {}).map(([k, v]) => [k, str(v)])),
  labels: {},
  images: p.images,
  hsnCode: p.hsnCode ?? "",
  gstRate: str(p.gstRate),
  collectionIds: p.collectionIds,
  variants: p.variants.map((v) => ({
    key: v.id,
    id: v.id,
    version: str(v.version),
    name: v.name,
    sku: v.sku,
    price: str(v.price),
    compareAtPrice: str(v.compareAtPrice),
    stock: str(v.stock),
    lowStockThreshold: str(v.lowStockThreshold),
    trackInventory: v.trackInventory,
    options: JSON.stringify(v.options ?? {}),
  })),
});

/** Values the chosen type has no field for, which saving would drop: [{label, value}]. */
export const droppedValues = (d: Draft, type: TypeDetail | null | undefined) =>
  Object.entries(d.attributes)
    .filter(([k, v]) => v.trim() !== "" && !type?.attributes.some((a) => a.key === k))
    .map(([k, v]) => ({ key: k, label: d.labels[k] ?? k, value: v }));
