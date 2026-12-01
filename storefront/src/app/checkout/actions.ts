"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import type { CheckoutField, CheckoutState, CheckoutValues } from "@/components/checkout-form";
import { getAddresses } from "@/lib/account";
import { ApiError, failureView } from "@/lib/api";
import { CART_RESET, checkoutCart, dropCart, setState, SIGNED_OUT, type CheckoutBody } from "@/lib/cart";
import { getSession } from "@/lib/session";

const FIELDS: CheckoutField[] = ["email", "addressId", "fullName", "phone", "line1", "line2", "city", "pincode", "stateCode", "paymentMethod", "buyerGstin"];
/** The card fields (Online only). Never put in the state sent back to the browser: an error leaves them as typed instead. */
const CARD = { cardNumber: "cardNumber", expiry: "cardExpiry", cvc: "cardCvc", name: "cardName" } as const;
const TO_LOGIN = "/login?next=%2Fcheckout";

/** The 409 codes after which the cart is still Active and the cart page shows why (spec §7.1 "Checkout"). */
const BACK_TO_CART = ["out_of_stock", "unavailable", "discount_invalid"];

/**
 * The checkout form's action (spec §7.6). With `intent=state` (Update) it puts the address state (a saved address's,
 * for a customer who picked one) on the cart, so the summary re-prices, and gives the form back as typed. Otherwise
 * it places the order from the cart, with the saved `addressId` or the typed address:
 * - 201: a guest's sf_cart is dropped and they go to /orders/{number}?token={accessToken}&placed=1; a signed-in
 *   customer goes to /account/orders/{number}?placed=1 (their next cart is a new one on the server);
 * - 401 (a customer's session the API no longer takes): to /login, back to /checkout after;
 * - 404 for a customer: the saved address is gone (the customer's cart itself always exists);
 * - 400: the API's message next to each field, everything typed kept;
 * - 409 out_of_stock, unavailable, discount_invalid: back to /cart?checkout={code}, which says why;
 * - 409 cart_closed, or no cart cookie (Back, then Place order again): drops the cookie, /cart?checkout=cart_closed;
 * - 409 concurrency (the cart changed meanwhile): the form again, re-priced, to confirm.
 */
export async function placeOrder(_: CheckoutState, data: FormData): Promise<CheckoutState> {
  const values: CheckoutValues = Object.fromEntries(FIELDS.map((k) => [k, String(data.get(k) ?? "").trim()]));

  const customer = Boolean(await getSession());

  if (data.get("intent") === "state") {
    let stateCode = values.stateCode || null;
    if (values.addressId) {
      try {
        stateCode = (await getAddresses()).find((a) => a.id === values.addressId)?.stateCode ?? null;
      } catch (e) {
        return { values, error: failureView(e).message };
      }
    }
    const error = await setState(stateCode);
    if (error === CART_RESET) redirect("/cart?reset=1");
    if (error === SIGNED_OUT) redirect(TO_LOGIN);
    return { values, error: error ?? undefined };
  }

  const body: CheckoutBody = { email: values.email!, paymentMethod: values.paymentMethod!, buyerGstin: values.buyerGstin || null };
  if (values.paymentMethod === "Online") {
    const typed = (k: keyof typeof CARD) => String(data.get(CARD[k]) ?? "").trim();
    body.card = { cardNumber: typed("cardNumber"), expiry: typed("expiry"), cvc: typed("cvc"), name: typed("name") };
  }
  if (values.addressId) body.addressId = values.addressId;
  else
    body.address = {
      fullName: values.fullName!,
      phone: values.phone!,
      line1: values.line1!,
      line2: values.line2 || null,
      city: values.city!,
      stateCode: values.stateCode!,
      pincode: values.pincode!,
    };
  let res;
  try {
    res = await checkoutCart(body);
  } catch (e) {
    return { values, error: failureView(e).message }; // the API can't be reached
  }

  if (!res) redirect("/cart?checkout=cart_closed");
  if (res.response.ok) {
    const { number, accessToken } = res.data as { number: string; accessToken: string };
    if (customer) {
      refresh(); // no cookie changes, so the header's cart count wouldn't re-render otherwise
      redirect(`/account/orders/${encodeURIComponent(number)}?placed=1`);
    }
    await dropCart();
    redirect(`/orders/${encodeURIComponent(number)}?token=${encodeURIComponent(accessToken)}&placed=1`);
  }

  const failure = failureView(new ApiError(res.response.status, res.error));
  if (res.response.status === 401) redirect(TO_LOGIN);
  if (customer && res.response.status === 404) {
    refresh();
    return { values: { ...values, addressId: "" }, error: "That saved address is gone. Pick another one" };
  }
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

  // A 400: "address.pincode" is the form's "pincode", "card.cvc" its "cardCvc"; anything without a field here (e.g. "lines")
  // is said above the button. A declined card (402) has no fields, so its sentence is said there too.
  const errors: Record<string, string> = {};
  const other: string[] = [];
  for (const [key, message] of Object.entries(failure.fields)) {
    const cardField = key.startsWith("card.") ? CARD[key.slice(5) as keyof typeof CARD] : undefined;
    const name = cardField ?? key.replace(/^address\./, "");
    if (cardField || (FIELDS as string[]).includes(name)) errors[name] = message;
    else other.push(message);
  }
  const fieldsOnly = Object.keys(errors).length > 0 && other.length === 0;
  return { values, errors, error: fieldsOnly ? undefined : other.join(" ") || failure.message };
}
