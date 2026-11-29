import "server-only";

/** A product variant as GET /store/products/{slug} returns it. */
export type Variant = {
  id: string;
  name: string;
  options: Record<string, string>;
  price: number;
  compareAtPrice: number | null;
  availability: string;
};

/** The option names and their values, both in the order the variants first use them (the picker's rows and chips). */
export function optionGroups(variants: Variant[]): { name: string; values: string[] }[] {
  const groups = new Map<string, string[]>();
  for (const v of variants)
    for (const [name, value] of Object.entries(v.options)) {
      const values = groups.get(name) ?? groups.set(name, []).get(name)!;
      if (!values.includes(value)) values.push(value);
    }
  return [...groups].map(([name, values]) => ({ name, values }));
}

/**
 * The variant a selection (from the URL, `?Size=1 kg&Flavour=Mango`) points at: the exact match; else, for a
 * combination that doesn't exist, the first variant with the option just changed, preferring one in stock;
 * else the first variant. Expects at least one variant.
 */
export function resolveVariant(variants: Variant[], selection: Record<string, string>, changed?: string): Variant {
  const exact = variants.find((v) => Object.entries(v.options).every(([k, value]) => selection[k] === value));
  if (exact) return exact;
  const withChanged = changed ? variants.filter((v) => v.options[changed] !== undefined && v.options[changed] === selection[changed]) : [];
  return withChanged.find((v) => v.availability !== "OutOfStock") ?? withChanged[0] ?? variants[0];
}
