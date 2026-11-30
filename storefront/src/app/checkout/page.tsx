import type { Metadata } from "next";
import { redirect, unstable_rethrow } from "next/navigation";
import { Bill } from "@/components/bill";
import { CheckoutForm } from "@/components/checkout-form";
import { Failure } from "@/components/failure";
import { PageEnter } from "@/components/motion/page-enter";
import { MiniLines } from "@/components/order-view";
import { addressLines, getAddresses, getEmail } from "@/lib/account";
import { failureView } from "@/lib/api";
import { getCart } from "@/lib/cart";
import { getSettings, getStates } from "@/lib/catalog";
import { PAYMENT_METHODS, paymentName } from "@/lib/orders";
import { getSession } from "@/lib/session";
import { placeOrder } from "./actions";

export const metadata: Metadata = { title: "Checkout" };

/** A signed-in customer's email and saved addresses; null for a guest, or a session the API no longer takes. */
async function customer() {
  if (!(await getSession())) return null;
  const [email, addresses] = await Promise.all([getEmail(), getAddresses().catch(() => [])]);
  return email === null ? null : { email, addresses };
}

/**
 * Spec §7.1 checkout, for a guest or a signed-in customer (their email, and a pick of their saved addresses). Without
 * a cart, or with a line that can't be bought, it goes back to the cart, which says why. The summary is what the cart
 * view says.
 */
export default async function CheckoutPage() {
  let data;
  try {
    const [cart, settings, states, me] = await Promise.all([getCart(), getSettings(), getStates(), customer()]);
    data = { cart, settings, states, me };
  } catch (e) {
    unstable_rethrow(e);
    return <Failure view={failureView(e)} retry="/checkout" />;
  }
  const { cart, settings, states, me } = data;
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
        customer={
          me
            ? {
                email: me.email,
                addresses: me.addresses.map((a) => ({ id: a.id, label: a.label, isDefault: a.isDefault, text: addressLines(a, states).join(", ") })),
              }
            : undefined
        }
        summary={
          <>
            <MiniLines
              lines={cart.lines.map((l) => ({
                key: l.variantId,
                name: l.productName,
                variantName: l.variantName,
                qty: l.qty,
                total: l.lineTotal,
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
