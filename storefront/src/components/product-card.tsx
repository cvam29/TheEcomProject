import Link from "next/link";
import type { ProductItem } from "@/lib/catalog";
import { markFor, NEUTRAL_TINT, store } from "@/content/store";
import { Mark } from "./mark";
import { Price } from "./price";
import { ProductImage } from "./product-image";

/**
 * A product in a grid. A listing item doesn't say which variant it shows, so the tile stays neutral grey
 * (spec §7.2, §8 item 7); "From" shows when the product has more than one variant.
 */
export function ProductCard({ item }: { item: ProductItem }) {
  const markValue = item.attributes[store.mark.attribute];
  const mark = markFor(store.mark.attribute, markValue);
  return (
    <Link className="pcard" href={`/products/${item.slug}`}>
      <ProductImage className="shot" image={item.image} name={item.name} tint={NEUTRAL_TINT} />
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
