import Link from "next/link";
import type { ProductItem } from "@/lib/catalog";
import { markFor, store, tintFor } from "@/content/store";
import { Mark } from "./mark";
import { Price } from "./price";
import { ProductImage } from "./product-image";

/**
 * A product in a grid, on the colour of the variant its "From" price is (the listing item's `options`, the cheapest
 * variant's); grey when that has no colour. "From" shows when the product has more than one variant.
 */
export function ProductCard({ item }: { item: ProductItem }) {
  const markValue = item.attributes[store.mark.attribute];
  const mark = markFor(store.mark.attribute, markValue);
  return (
    <Link className="pcard" href={`/products/${item.slug}`}>
      <ProductImage className="shot" image={item.image} name={item.name} tint={tintFor(item.options)} />
      <span className="stack tight">
        <span className="name">{item.name}</span>
        {mark && (
          <span className="small muted">
            <Mark kind={mark}>{String(markValue)}</Mark>
          </span>
        )}
        {item.priceFrom !== null && <Price price={item.priceFrom} compareAtPrice={item.compareAtPrice} from={item.variantCount > 1} />}
        {item.availability === "OutOfStock" && <span className="small dot off">Out of stock</span>}
      </span>
    </Link>
  );
}
