"use server";

import { redirect } from "next/navigation";
import type { CartState } from "@/components/cart-form";
import { addToCart } from "@/lib/cart";

/** Prefix of the hidden inputs that repeat the chosen variant's options (page.tsx), so the page comes back on that variant. */
const OPTION = "o:";

/**
 * Add to cart: adds `qty` (1 to 99) of the variant, then back to the same variant with `?added=1` (and quantity 1),
 * where the page shows "Added to cart".
 */
export async function addToCartAction(_: CartState, data: FormData): Promise<CartState> {
  const qty = Number(data.get("qty"));
  if (!Number.isInteger(qty) || qty < 1 || qty > 99) return { error: "Choose a quantity from 1 to 99" };
  const error = await addToCart(String(data.get("variantId") ?? ""), qty);
  if (error) return { error };
  const back = new URLSearchParams();
  for (const [key, value] of data) if (key.startsWith(OPTION)) back.append(key.slice(OPTION.length), String(value));
  back.set("added", "1");
  redirect(`/products/${encodeURIComponent(String(data.get("slug") ?? ""))}?${back}`);
}
