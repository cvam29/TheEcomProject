import type { CSSProperties } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { unstable_rethrow } from "next/navigation";
import { ArrowRight } from "lucide-react";
import { Bill } from "@/components/bill";
import { CartForm } from "@/components/cart-form";
import { Failure } from "@/components/failure";
import { MeterFill } from "@/components/motion/meter-fill";
import { CountTo } from "@/components/motion/count-to";
import { PageEnter } from "@/components/motion/page-enter";
import { Notice } from "@/components/notice";
import { ProductImage } from "@/components/product-image";
import { QtyStepper } from "@/components/qty-stepper";
import { SubmitButton } from "@/components/submit-button";
import { failureView } from "@/lib/api";
import { discountErrorMessage, freeDeliveryProgress, getCart, lineErrorMessage } from "@/lib/cart";
import { getSettings, getStates } from "@/lib/catalog";
import { inr } from "@/lib/money";
import { store, tintFor } from "@/content/store";
import { applyDiscount, removeDiscount, setDeliveryState, setLineQty } from "./actions";

export const metadata: Metadata = { title: "Your cart" };

/** Why Place order sent the shopper back here (/cart?checkout={code}, from the checkout action): title and next step. */
const CHECKOUT_REFUSED: Record<string, [string, string]> = {
  out_of_stock: ["Something sold out while you were checking out", "Remove it or lower the quantity, then check out again"],
  unavailable: ["Something in your cart is no longer sold", "Remove it, then check out again"],
  discount_invalid: ["Your discount code stopped working", "Remove it or try another, then check out again"],
  cart_closed: ["This cart was already checked out", "Your order is placed. The link in its confirmation email opens it"],
};

/**
 * Spec §7.1 cart: lines with steppers and Remove, line errors, the discount code, "Delivering to" for the GST
 * preview, totals, the free-delivery bar and Check out. Every change is a form posted to a Server Action that
 * redirects back, so it all works without JavaScript. Figures are what the cart view says; nothing is worked out here.
 */
export default async function CartPage({ searchParams }: PageProps<"/cart">) {
  const sp = await searchParams;
  let data;
  try {
    const [cart, settings, states] = await Promise.all([getCart(), getSettings(), getStates()]);
    data = { cart, settings, states };
  } catch (e) {
    unstable_rethrow(e);
    return <Failure view={failureView(e)} retry="/cart" />;
  }
  const { cart, settings, states } = data;
  const back = typeof sp.checkout === "string" && Object.hasOwn(CHECKOUT_REFUSED, sp.checkout) ? CHECKOUT_REFUSED[sp.checkout] : null;
  const reset = (sp.reset === "1" || back) && (
    <Notice tone="warn">
      <b>{back ? back[0] : "Your cart was reset"}</b>
      <p>{back ? back[1] : "It had already been checked out, or it expired"}</p>
    </Notice>
  );

  if (!cart || cart.lines.length === 0)
    return (
      <PageEnter className="wrap stack wide">
        <h1 className="page-t">Your cart</h1>
        {reset}
        <Notice>
          <b>Your cart is empty</b>
          <p>
            <Link href="/products">{store.words.shopAll}</Link>
          </p>
        </Notice>
      </PageEnter>
    );

  const applied = cart.discountCode && !cart.discountError;
  const blocked = cart.lines.filter((l) => l.error).length;
  const after = cart.subtotal - cart.discountTotal;
  // No nudge when delivery is always free (flat shipping 0), as the header strip.
  const progress = settings.flatShipping > 0 ? freeDeliveryProgress(after, settings.freeShippingOver) : null;
  const itemCount = cart.lines.reduce((n, l) => n + l.qty, 0);

  return (
    <PageEnter className="wrap stack wide">
      <div className="spread">
        <h1 className="page-t">Your cart</h1>
        <span className="muted small">
          {itemCount} {itemCount === 1 ? "item" : "items"}
        </span>
      </div>
      {reset}
      <div className="two">
        <div className="panel">
          <div className="lines">
            {cart.lines.map((l) => {
              const href = l.productSlug ? `/products/${encodeURIComponent(l.productSlug)}` : null;
              return (
                <div key={l.variantId} className="line" style={{ "--c": tintFor(l.options) } as CSSProperties}>
                  {href ? (
                    <Link className="shot" href={href} aria-label={l.productName}>
                      <ProductImage image={l.image} name={l.productName} />
                    </Link>
                  ) : (
                    <span className="shot">
                      <ProductImage image={l.image} name={l.productName} />
                    </span>
                  )}
                  <div className="stack tight">
                    <div className="spread">
                      <span>
                        {href ? (
                          <Link href={href}>
                            <b>{l.productName}</b>
                          </Link>
                        ) : (
                          <b>{l.productName}</b>
                        )}
                        <br />
                        <span className="small muted">
                          {l.variantName}, {inr(l.unitPrice)} each
                        </span>
                      </span>
                      {/* Error lines are left out of the totals, so they show no total. */}
                      {!l.error && (
                        <b className="ltot">
                          <CountTo value={l.lineTotal} prefix="₹" />
                        </b>
                      )}
                    </div>
                    {l.error && <p className="err">{lineErrorMessage(l.error)}</p>}
                    <QtyStepper variantId={l.variantId} qty={l.qty} name={l.productName} action={setLineQty} />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <aside className="panel stack">
          <h2>Summary</h2>
          {applied ? (
            <div className="stack tight">
              <span className="lbl">Discount code</span>
              <CartForm action={removeDiscount} className="spread">
                <span>
                  <b>{cart.discountCode}</b> applied
                </span>
                <SubmitButton className="linkbtn small" pendingLabel="Removing…">
                  Remove
                </SubmitButton>
              </CartForm>
            </div>
          ) : (
            <CartForm action={applyDiscount} className="stack tight">
              <label className="lbl" htmlFor="f-code">
                Discount code
              </label>
              <div className="row nowrap">
                <input
                  className="input"
                  id="f-code"
                  name="code"
                  defaultValue={cart.discountCode ?? ""}
                  autoComplete="off"
                  aria-invalid={cart.discountError ? true : undefined}
                  aria-describedby={cart.discountError ? "f-code-error" : undefined}
                />
                <SubmitButton className="btn ghost" pendingLabel="Applying…">
                  Apply
                </SubmitButton>
              </div>
              {cart.discountError && (
                <p className="err" id="f-code-error">
                  {discountErrorMessage(cart.discountError)}
                </p>
              )}
            </CartForm>
          )}

          <CartForm action={setDeliveryState} className="field">
            <label htmlFor="f-state">Delivering to</label>
            <div className="row nowrap">
              <select className="input" id="f-state" name="state" defaultValue={cart.stateCode ?? ""}>
                <option value="">Choose a state to see the GST split</option>
                {states.map((s) => (
                  <option key={s.code} value={s.code}>
                    {s.name}
                  </option>
                ))}
              </select>
              <SubmitButton className="btn ghost" pendingLabel="Updating…">
                Update
              </SubmitButton>
            </div>
          </CartForm>

          <Bill
            subtotal={cart.subtotal}
            discountTotal={cart.discountTotal}
            discountCode={cart.discountCode}
            shippingTotal={cart.shippingTotal}
            total={cart.total}
            tax={cart.tax}
          />

          {progress && (
            <div className="stack tight" style={{ paddingTop: 4 }}>
              <p className="small">
                {progress.remaining > 0 ? `${inr(progress.remaining)} more for free delivery` : <span className="dot">You get free delivery</span>}
              </p>
              <MeterFill
                label="Progress to free delivery"
                now={Math.min(after, settings.freeShippingOver)}
                max={settings.freeShippingOver}
                fraction={progress.fraction}
              />
            </div>
          )}

          {blocked > 0 ? (
            <>
              <p className="err">Fix the {blocked === 1 ? "item" : "items"} marked above before you check out</p>
              <button type="button" className="btn block" disabled>
                Check out
              </button>
            </>
          ) : (
            <Link className="btn block" href="/checkout">
              Check out
              <ArrowRight className="ico" aria-hidden="true" />
            </Link>
          )}
        </aside>
      </div>
    </PageEnter>
  );
}
