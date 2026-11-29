import { inr } from "@/lib/money";
import { CountTo } from "./motion/count-to";

/**
 * A price with its compare-at price struck through and the saving tagged, as the API gives them (GST included).
 * `count` makes the main figure count to a new value when it changes (the product page's variant picker).
 */
export function Price({ price, compareAtPrice, from, count }: { price: number; compareAtPrice?: number | null; from?: boolean; count?: boolean }) {
  const was = compareAtPrice && compareAtPrice > price ? compareAtPrice : null;
  return (
    <span>
      {from && <span className="small muted">From </span>}
      <span className="price">
        {count ? <CountTo value={price} prefix="₹" /> : inr(price)}
        {was && (
          <>
            <span className="was">{inr(was)}</span>
            <span className="save">Save {inr(was - price)}</span>
          </>
        )}
      </span>
    </span>
  );
}
