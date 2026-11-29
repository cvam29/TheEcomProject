"use server";

import { redirect } from "next/navigation";
import type { CartState } from "@/components/cart-form";
import { CART_RESET, setDiscount, setQty, setState } from "@/lib/cart";

/** Back to the cart (post, redirect, get); a cart that was reset says so there, since its forms are gone with it. */
function back(error: string | null): CartState {
  if (error === CART_RESET) redirect("/cart?reset=1");
  if (error) return { error };
  redirect("/cart");
}

const text = (data: FormData, key: string) => String(data.get(key) ?? "").trim();

/** A line's stepper or Remove: sets the quantity the pressed button carries (0 removes the line). */
export async function setLineQty(_: CartState, data: FormData): Promise<CartState> {
  const qty = Number(text(data, "qty"));
  if (!Number.isInteger(qty) || qty < 0) return { error: "That quantity can't be used" };
  return back(await setQty(text(data, "variantId"), qty));
}

/** Apply a discount code; an empty box removes it. */
export async function applyDiscount(_: CartState, data: FormData): Promise<CartState> {
  return back(await setDiscount(text(data, "code") || null));
}

export async function removeDiscount(): Promise<CartState> {
  return back(await setDiscount(null));
}

/** "Delivering to": the state for the GST preview; the blank option clears it. */
export async function setDeliveryState(_: CartState, data: FormData): Promise<CartState> {
  return back(await setState(text(data, "state") || null));
}
