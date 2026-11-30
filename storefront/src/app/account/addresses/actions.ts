"use server";

import { redirect } from "next/navigation";
import type { AddressState, AddressValues } from "@/components/address-form";
import type { CartState } from "@/components/cart-form";
import { deleteAddress, makeDefaultAddress, saveAddress } from "@/lib/account";
import { safeNext } from "@/lib/session";

const FIELDS = ["label", "fullName", "phone", "line1", "line2", "city", "pincode", "stateCode"] as const;
const LIST = "/account/addresses";

/**
 * Saves a new address, or the one `id` names: then on to `next` (a path on this site, e.g. back to the checkout) or
 * the list. A 400 puts the API's message next to each field and keeps everything typed; an address deleted meanwhile
 * goes back to the list.
 */
export async function saveAddressAction(_: AddressState, data: FormData): Promise<AddressState> {
  const values: AddressValues = Object.fromEntries(FIELDS.map((k) => [k, String(data.get(k) ?? "").trim()]));
  const next = data.get("next");
  const failure = await saveAddress(String(data.get("id") ?? "") || null, {
    label: values.label!,
    fullName: values.fullName!,
    phone: values.phone!,
    line1: values.line1!,
    line2: values.line2 || null,
    city: values.city!,
    stateCode: values.stateCode!,
    pincode: values.pincode!,
  });
  if (!failure) redirect(typeof next === "string" && next ? safeNext(next) : LIST);
  if (failure.kind === "not-found") redirect(LIST);
  const known = (k: string) => (FIELDS as readonly string[]).includes(k);
  const errors = Object.fromEntries(Object.entries(failure.fields).filter(([k]) => known(k)));
  const other = Object.entries(failure.fields)
    .filter(([k]) => !known(k))
    .map(([, m]) => m);
  return { values, errors, error: other.join(" ") || (Object.keys(errors).length ? undefined : failure.message) };
}

/** Back to the list when it worked, else the sentence, under the button. */
function back(failure: { message: string } | null): CartState {
  if (failure) return { error: failure.message };
  redirect(LIST);
}

export async function deleteAddressAction(_: CartState, data: FormData): Promise<CartState> {
  return back(await deleteAddress(String(data.get("id") ?? "")));
}

export async function makeDefaultAction(_: CartState, data: FormData): Promise<CartState> {
  return back(await makeDefaultAddress(String(data.get("id") ?? "")));
}
