import type { ReactNode } from "react";
import Link from "next/link";
import { Minus, Plus } from "lucide-react";
import { CartForm, type CartAction } from "./cart-form";
import { SubmitButton } from "./submit-button";

const minus = <Minus className="ico" aria-hidden="true" />;
const plus = <Plus className="ico" aria-hidden="true" />;

/**
 * The product page's quantity (1 to 99) before Add to cart: − and + are links to the same variant with another `qty`,
 * so it works without JavaScript and the page stays mounted with it. An end of the range is a disabled button.
 */
export function QtyLinks({ qty, href }: { qty: number; href: (qty: number) => string }) {
  const step = (to: number, label: string, icon: ReactNode) =>
    to < 1 || to > 99 ? (
      <button type="button" aria-label={label} disabled>
        {icon}
      </button>
    ) : (
      <Link href={href(to)} aria-label={label} scroll={false}>
        {icon}
      </Link>
    );
  return (
    <div className="qty" role="group" aria-label="Quantity">
      {step(qty - 1, "One fewer", minus)}
      <span>{qty}</span>
      {step(qty + 1, "One more", plus)}
    </div>
  );
}

/**
 * A cart line's quantity and Remove: one form whose buttons each post the line's new quantity (− one fewer, + one
 * more, Remove 0; 0 removes the line), so it works without JavaScript and one error shows under the row.
 */
export function QtyStepper({ variantId, qty, name, action }: { variantId: string; qty: number; name: string; action: CartAction }) {
  return (
    <CartForm action={action} className="row">
      <input type="hidden" name="variantId" value={variantId} />
      <div className="qty" role="group" aria-label={`Quantity of ${name}`}>
        <SubmitButton className="" name="qty" value={qty - 1} aria-label="One fewer">
          {minus}
        </SubmitButton>
        <span>{qty}</span>
        <SubmitButton className="" name="qty" value={qty + 1} aria-label="One more">
          {plus}
        </SubmitButton>
      </div>
      <SubmitButton className="linkbtn small" name="qty" value={0} pendingLabel="Removing…">
        Remove
      </SubmitButton>
    </CartForm>
  );
}
