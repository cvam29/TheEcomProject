import type { CartTax } from "@/lib/cart";
import { inr, inr2 } from "@/lib/money";
import { CountTo } from "./motion/count-to";

/**
 * The totals as the cart (or, from SF3, the order) says them: subtotal, discount, delivery and total, then the GST
 * note once a state is known. Subtotal and total count to new values when they change.
 */
export function Bill({
  subtotal,
  discountTotal,
  discountCode,
  shippingTotal,
  total,
  tax,
}: {
  subtotal: number;
  discountTotal: number;
  discountCode: string | null;
  shippingTotal: number;
  total: number;
  tax: CartTax | null;
}) {
  const gst = tax ? tax.cgstTotal + tax.sgstTotal + tax.igstTotal : 0;
  return (
    <>
      <div className="bill">
        <span>Subtotal</span>
        <span>
          <CountTo value={subtotal} prefix="₹" />
        </span>
        {discountTotal > 0 && (
          <>
            <span>Discount ({discountCode})</span>
            <span>−{inr(discountTotal)}</span>
          </>
        )}
        <span>Delivery</span>
        <span>{shippingTotal > 0 ? inr(shippingTotal) : "Free"}</span>
        <span className="tot">Total</span>
        <span className="tot">
          <CountTo value={total} prefix="₹" />
        </span>
      </div>
      {tax && gst > 0 && (
        <p className="small muted">
          Includes GST of {inr2(gst)} (
          {tax.igstTotal > 0 ? `IGST ${inr2(tax.igstTotal)}` : `CGST ${inr2(tax.cgstTotal)} and SGST ${inr2(tax.sgstTotal)}`})
        </p>
      )}
    </>
  );
}
