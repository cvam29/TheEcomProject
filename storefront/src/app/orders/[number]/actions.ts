"use server";

import { redirect } from "next/navigation";
import type { CartState } from "@/components/cart-form";
import { cancelOrder, payOrder, type PayRefused } from "@/lib/orders";

/**
 * Cancel on the order page: the guest's order (with its token) or, without one, the signed-in customer's (SF4).
 * Back to the same order page when it worked; otherwise the one sentence saying why, under the button.
 */
export async function cancelOrderAction(_: CartState, data: FormData): Promise<CartState> {
  const number = String(data.get("number") ?? "");
  const token = String(data.get("token") ?? "") || undefined;
  const error = await cancelOrder(number, token);
  if (error) return { error };
  const n = encodeURIComponent(number);
  redirect(token ? `/orders/${n}?token=${encodeURIComponent(token)}` : `/account/orders/${n}`);
}

/** Pay by test card on the order page, guest or customer like Cancel. Back to the order page with `paid=1` when it worked. */
export async function payOrderAction(_: PayRefused | null, data: FormData): Promise<PayRefused | null> {
  const field = (k: string) => String(data.get(k) ?? "").trim();
  const number = field("number");
  const token = field("token") || undefined;
  const refused = await payOrder(number, token, { cardNumber: field("cardNumber"), expiry: field("expiry"), cvc: field("cvc"), name: field("name") });
  if (refused) return refused;
  const n = encodeURIComponent(number);
  redirect(token ? `/orders/${n}?token=${encodeURIComponent(token)}&paid=1` : `/account/orders/${n}?paid=1`);
}
