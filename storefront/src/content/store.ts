// Store content: everything the API has no field for (spec §7.7). A fork edits this file, src/brand/ and
// the help pages in ./help/; component code never names a store, a product line, an option value or an attribute key.
// These are the template's demo values for the supplements store. Replace them with the real ones before launch.
// The store's name and GSTIN are not here: they come from the API's /store/settings.

export type MarkKind = "veg" | "nonveg";

export const store = {
  hero: {
    title: "Read the label before you buy",
    lead: "Every product here shows its servings, diet, best-before date and full price, GST included",
    /** The attributes the home hero's label panel shows, in this order. */
    facts: ["servings", "diet", "expiry"],
  },
  /** The "Shop by …" links on the home page: one per option of this filterable attribute. */
  shopBy: { attribute: "goal", title: "Shop by goal" },
  /** The product page: the attributes in the line under its name (in order), and the label panel's closing line. */
  product: { byline: ["brand", "diet"], labelFoot: "Check the pack for the full ingredient list" },
  /** Words for the whole catalogue: "Shop all supplements", the search box. */
  words: { all: "All supplements", shopAll: "Shop all supplements", search: "Search supplements" },
  /** The variant option that tints product tiles, and the colour for each of its values. */
  tintOption: "Flavour",
  optionColours: {
    Chocolate: "#6b3f2a",
    Vanilla: "#e2cd86",
    Mango: "#f2a20c",
    "Kesar pista": "#9fb54c",
    Coffee: "#8b5e3c",
    Citrus: "#e8cc2f",
    Berry: "#b4326a",
  } as Record<string, string>,
  /** The attribute that carries a food mark, and the mark for each value (the legal Indian veg and non-veg marks). */
  mark: { attribute: "diet", values: { Veg: "veg", "Non-veg": "nonveg" } as Record<string, MarkKind> },
  /** The footer's legal lines and the support address. */
  legal: {
    name: "Demo Store Private Limited",
    address: "12 MG Road, Bengaluru, Karnataka 560001",
    licence: "FSSAI licence 10012345000123",
    email: "help@demostore.example",
  },
  /** Shown on the order page while a bank transfer is due. */
  bank: { name: "Demo Store Private Limited", account: "5020 0012 3456 78", ifsc: "HDFC0000123" },
  /** The help pages (src/content/help/<slug>.md; the title is the page heading), in footer order. */
  help: [
    { slug: "delivery-and-returns", title: "Delivery and returns" },
    { slug: "contact", title: "Contact us" },
    { slug: "privacy", title: "Privacy" },
    { slug: "terms", title: "Terms" },
  ],
};

/** The neutral tile colour: options without a tint option, or a value with no colour here. */
export const NEUTRAL_TINT = "#b9bdd0";

/** The tile colour for a variant's options. */
export const tintFor = (options?: Record<string, string>) => store.optionColours[options?.[store.tintOption] ?? ""] ?? NEUTRAL_TINT;

/** The food mark for an attribute value, if this store has one. */
export const markFor = (key: string, value: unknown): MarkKind | undefined =>
  key === store.mark.attribute && typeof value === "string" ? store.mark.values[value] : undefined;
