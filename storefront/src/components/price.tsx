import { inr } from "@/lib/money";

/** A price with its compare-at price struck through and the saving tagged, as the API gives them (GST included). */
export function Price({ price, compareAtPrice, from }: { price: number; compareAtPrice?: number | null; from?: boolean }) {
  const was = compareAtPrice && compareAtPrice > price ? compareAtPrice : null;
  return (
    <span>
      {from && <span className="small muted">From </span>}
      <span className="price">
        {inr(price)}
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
