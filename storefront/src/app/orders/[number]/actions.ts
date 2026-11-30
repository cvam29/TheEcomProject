"use server";

import { redirect } from "next/navigation";
import type { CartState } from "@/components/cart-form";
import { cancelOrder } from "@/lib/orders";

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
