import { test } from "node:test";
import assert from "node:assert/strict";
import { optionGroups, resolveVariant, type Variant } from "./variants.ts";

const v = (id: string, options: Record<string, string>, availability = "InStock"): Variant => ({
  id,
  name: Object.values(options).join(" "),
  options,
  price: 100,
  compareAtPrice: null,
  availability,
});

// The mock-up's Whey Protein Isolate: "2 kg Kesar pista" doesn't exist and "2 kg Mango" is out of stock.
const whey = [
  v("1-choc", { Size: "1 kg", Flavour: "Chocolate" }),
  v("1-mango", { Size: "1 kg", Flavour: "Mango" }),
  v("1-kp", { Size: "1 kg", Flavour: "Kesar pista" }, "Low"),
  v("2-choc", { Size: "2 kg", Flavour: "Chocolate" }),
  v("2-mango", { Size: "2 kg", Flavour: "Mango" }, "OutOfStock"),
];

test("resolveVariant_exact_match", () => {
  assert.equal(resolveVariant(whey, { Size: "1 kg", Flavour: "Mango" }).id, "1-mango");
  assert.equal(resolveVariant(whey, { Size: "2 kg", Flavour: "Mango" }).id, "2-mango");
});

test("resolveVariant_missing_combination_falls_back_to_changed_option_in_stock_first", () => {
  // Size just changed to 2 kg while Kesar pista was picked: the first 2 kg variant.
  assert.equal(resolveVariant(whey, { Size: "2 kg", Flavour: "Kesar pista" }, "Size").id, "2-choc");
  // Flavour just changed to Mango: the first Mango variant is out of stock, so the one in stock wins.
  const variants = [
    v("a", { Size: "1 kg", Flavour: "Mango" }, "OutOfStock"),
    v("b", { Size: "2 kg", Flavour: "Mango" }),
    v("c", { Size: "5 kg", Flavour: "Chocolate" }),
  ];
  assert.equal(resolveVariant(variants, { Size: "5 kg", Flavour: "Mango" }, "Flavour").id, "b");
  // Nothing changed (a stale link): the first variant.
  assert.equal(resolveVariant(variants, { Size: "9 kg" }).id, "a");
});

test("resolveVariant_single_variant_ignores_selection", () => {
  const only = [v("mv-60", { Pack: "60 tablets" })];
  assert.equal(resolveVariant(only, { Pack: "90 tablets", Size: "1 kg" }, "Pack").id, "mv-60");
  assert.equal(resolveVariant(only, {}).id, "mv-60");
});

test("optionGroups_keeps_first_seen_order", () => {
  assert.deepEqual(optionGroups(whey), [
    { name: "Size", values: ["1 kg", "2 kg"] },
    { name: "Flavour", values: ["Chocolate", "Mango", "Kesar pista"] },
  ]);
});
