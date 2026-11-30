"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import type { CheckoutField, CheckoutState, CheckoutValues } from "@/components/checkout-form";
import { ApiError, failureView } from "@/lib/api";
import { CART_RESET, checkoutCart, dropCart, setState } from "@/lib/cart";

const FIELDS: CheckoutField[] = ["email", "fullName", "phone", "line1", "line2", "city", "pincode", "stateCode", "paymentMethod", "buyerGstin"];

/** The 409 codes after which the cart is still Active and the cart page shows why (spec §7.1 "Checkout"). */
const BACK_TO_CART = ["out_of_stock", "unavailable", "discount_invalid"];

/**
 * The checkout form's action (spec §7.6). With `intent=state` (Update) it puts the address state on the cart, so
 * the summary re-prices, and gives the form back as typed. Otherwise it places the order from the guest cart:
 * - 201: drops sf_cart and goes to /orders/{number}?token={accessToken}&placed=1;
 * - 400: the API's message next to each field, everything typed kept;
 * - 409 out_of_stock, unavailable, discount_invalid: back to /cart?checkout={code}, which says why;
 * - 409 cart_closed, or no cart cookie (Back, then Place order again): drops the cookie, /cart?checkout=cart_closed;
 * - 409 concurrency (the cart changed meanwhile): the form again, re-priced, to confirm.
 */
export async function placeOrder(_: CheckoutState, data: FormData): Promise<CheckoutState> {
  const values: CheckoutValues = Object.fromEntries(FIELDS.map((k) => [k, String(data.get(k) ?? "").trim()]));

  if (data.get("intent") === "state") {
    const error = await setState(values.stateCode || null);
    if (error === CART_RESET) redirect("/cart?reset=1");
    return { values, error: error ?? undefined };
  }

  let res;
  try {
    res = await checkoutCart({
      email: values.email!,
      address: {
        fullName: values.fullName!,
        phone: values.phone!,
        line1: values.line1!,
        line2: values.line2 || null,
        city: values.city!,
        stateCode: values.stateCode!,
        pincode: values.pincode!,
      },
      paymentMethod: values.paymentMethod!,
      buyerGstin: values.buyerGstin || null,
    });
  } catch (e) {
    return { values, error: failureView(e).message }; // the API can't be reached
  }

  if (!res) redirect("/cart?checkout=cart_closed");
  if (res.response.ok) {
    const { number, accessToken } = res.data as { number: string; accessToken: string };
    await dropCart();
    redirect(`/orders/${encodeURIComponent(number)}?token=${encodeURIComponent(accessToken)}&placed=1`);
  }

  const failure = failureView(new ApiError(res.response.status, res.error));
  if (res.response.status === 404) {
    await dropCart();
    redirect("/cart?reset=1");
  }
  if (failure.code === "cart_closed") {
    await dropCart();
    redirect("/cart?checkout=cart_closed");
  }
  if (failure.code && BACK_TO_CART.includes(failure.code)) redirect(`/cart?checkout=${failure.code}`);
  if (failure.code === "concurrency") {
    refresh();
    return { values, error: "Your cart changed while you were checking out. Check the summary, then place the order again" };
  }

  // A 400: "address.pincode" is the form's "pincode"; anything without a field here (e.g. "lines") is said above the button.
  const errors: Record<string, string> = {};
  const other: string[] = [];
  for (const [key, message] of Object.entries(failure.fields)) {
    const name = key.replace(/^address\./, "");
    if ((FIELDS as string[]).includes(name)) errors[name] = message;
    else other.push(message);
  }
  const fieldsOnly = Object.keys(errors).length > 0 && other.length === 0;
  return { values, errors, error: fieldsOnly ? undefined : other.join(" ") || failure.message };
}
