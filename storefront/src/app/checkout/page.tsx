import type { Metadata } from "next";
import { redirect, unstable_rethrow } from "next/navigation";
import { Bill } from "@/components/bill";
import { CheckoutForm } from "@/components/checkout-form";
import { Failure } from "@/components/failure";
import { PageEnter } from "@/components/motion/page-enter";
import { MiniLines } from "@/components/order-view";
import { failureView } from "@/lib/api";
import { getCart } from "@/lib/cart";
import { getSettings, getStates } from "@/lib/catalog";
import { PAYMENT_METHODS, paymentName } from "@/lib/orders";
import { placeOrder } from "./actions";

export const metadata: Metadata = { title: "Checkout" };

/**
 * Spec §7.1 checkout, for a guest (a signed-in customer's saved addresses come in SF4). Without a cart, or with a
 * line that can't be bought, it goes back to the cart, which says why. The summary is what the cart view says.
 */
export default async function CheckoutPage() {
  let data;
  try {
    const [cart, settings, states] = await Promise.all([getCart(), getSettings(), getStates()]);
    data = { cart, settings, states };
  } catch (e) {
    unstable_rethrow(e);
    return <Failure view={failureView(e)} retry="/checkout" />;
  }
  const { cart, settings, states } = data;
  if (!cart || cart.lines.length === 0 || cart.errors.length > 0) redirect("/cart");

  const methods = settings.paymentMethods.map((value) => ({ value, name: paymentName(value), help: PAYMENT_METHODS[value]?.help ?? "" }));
  return (
    <PageEnter className="wrap stack">
      <h1 className="page-t">Checkout</h1>
      <CheckoutForm
        action={placeOrder}
        states={states}
        methods={methods}
        stateCode={cart.stateCode ?? null}
        summary={
          <>
            <MiniLines
              lines={cart.lines.map((l) => ({
                key: l.variantId,
                name: l.productName,
                variantName: l.variantName,
                qty: l.qty,
                total: l.lineTotal,
                slug: l.productSlug,
                image: l.image,
                options: l.options,
              }))}
            />
            <Bill
              subtotal={cart.subtotal}
              discountTotal={cart.discountTotal}
              discountCode={cart.discountCode}
              shippingTotal={cart.shippingTotal}
              total={cart.total}
              tax={cart.tax}
            />
          </>
        }
      />
    </PageEnter>
  );
}
