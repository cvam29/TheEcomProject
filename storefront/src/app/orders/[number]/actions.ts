"use server";

import { redirect } from "next/navigation";
import type { CartState } from "@/components/cart-form";
import { cancelOrder, postReview } from "@/lib/orders";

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

/**
 * Review one line of a Delivered order (the guest's with its token, else the signed-in customer's). Back to the same
 * order page when it worked, where the line now says "You reviewed this"; otherwise the sentence saying why.
 */
export async function reviewAction(_: CartState, data: FormData): Promise<CartState> {
  const rating = Number(data.get("rating"));
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) return { error: "Choose 1 to 5 stars" };
  const number = String(data.get("number") ?? "");
  const token = String(data.get("token") ?? "") || undefined;
  const error = await postReview(number, token, { variantId: String(data.get("variantId") ?? ""), rating, body: String(data.get("body") ?? "") });
  if (error) return { error };
  const n = encodeURIComponent(number);
  redirect(token ? `/orders/${n}?token=${encodeURIComponent(token)}` : `/account/orders/${n}`);
}
