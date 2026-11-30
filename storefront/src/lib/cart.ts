import "server-only";
import { cache } from "react";
// The .ts extension lets the unit tests (plain Node) load this file; Next resolves it the same.
import { api, ApiError, failureView } from "./api.ts";
import type { components } from "./schema";

/** A cart line as the cart view gives it (docs/STOREFRONT.md "Reading the view"). */
export type CartLine = Omit<components["schemas"]["CartLineView"], "qty" | "unitPrice" | "lineTotal" | "options"> & {
  qty: number;
  unitPrice: number;
  lineTotal: number;
  options: Record<string, string>;
};
export type CartTax = { taxableTotal: number; cgstTotal: number; sgstTotal: number; igstTotal: number };
export type CartView = Omit<components["schemas"]["CartView"], "lines" | "subtotal" | "discountTotal" | "shippingTotal" | "total" | "tax"> & {
  lines: CartLine[];
  subtotal: number;
  discountTotal: number;
  shippingTotal: number;
  total: number;
  tax: CartTax | null;
};

/** What a cart change tells the shopper when the cart behind the cookie is gone (404) or closed (409 cart_closed). */
export const CART_RESET = "Your cart was reset";

const COOKIE = "sf_cart";
type Ref = { id: string; token: string };

// Imported on use, so the unit tests (plain Node, which can't resolve "next/headers" from ESM) can load this file.
const jar = async () => (await import("next/headers")).cookies();

/** The cookie's {id, token}, or null when there is none or it isn't what we wrote. */
async function readRef(): Promise<Ref | null> {
  const raw = (await jar()).get(COOKIE)?.value;
  if (!raw) return null;
  try {
    const { id, token } = JSON.parse(raw) as Partial<Ref>;
    return typeof id === "string" && /^[0-9a-f-]{36}$/i.test(id) && typeof token === "string" && token ? { id, token } : null;
  } catch {
    return null;
  }
}

/** httpOnly, SameSite=Lax, Secure in production, 30 days: the API's guest cart lifetime (spec §7.4). */
async function writeRef(ref: Ref) {
  (await jar()).set(COOKIE, JSON.stringify(ref), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    maxAge: 60 * 60 * 24 * 30,
    path: "/",
  });
}

/** Forgets the guest cart (a closed or missing cart, and after checkout in SF3). Server Actions and Route Handlers only. */
export async function dropCart() {
  (await jar()).delete(COOKIE);
}

/**
 * A guest cart call's params and token header. The OpenAPI document doesn't declare the cart group's path params
 * (`{id}`, `{variantId}`), so they are typed loosely here; openapi-fetch still fills them in.
 */
const guest = (ref: Ref, path: Record<string, string> = {}) => ({
  params: { path: { id: ref.id, ...path } } as never,
  headers: { "X-Cart-Token": ref.token },
});

const view = (c: components["schemas"]["CartView"]): CartView => ({
  ...c,
  lines: c.lines.map((l) => ({
    ...l,
    qty: Number(l.qty),
    unitPrice: Number(l.unitPrice),
    lineTotal: Number(l.lineTotal),
    options: l.options as Record<string, string>,
  })),
  subtotal: Number(c.subtotal),
  discountTotal: Number(c.discountTotal),
  shippingTotal: Number(c.shippingTotal),
  total: Number(c.total),
  tax: c.tax && {
    taxableTotal: Number(c.tax.taxableTotal),
    cgstTotal: Number(c.tax.cgstTotal),
    sgstTotal: Number(c.tax.sgstTotal),
    igstTotal: Number(c.tax.igstTotal),
  },
});

/** The cart behind `ref`, or null when the API no longer has it (404) or it is closed (Converted, Merged). Throws on other failures. */
async function load(ref: Ref): Promise<CartView | null> {
  const res = await api().GET("/store/carts/{id}", guest(ref));
  if (res.response.status === 404) return null;
  if (!res.response.ok) throw new ApiError(res.response.status, res.error);
  const cart = view(res.data!);
  return cart.status === "Active" ? cart : null;
}

/**
 * The guest cart, or null without a cookie, with a cookie that isn't valid JSON, or when the cart is gone or closed.
 * Never creates a cart and never writes the cookie (pages can't); the next change replaces a bad one. Once per request.
 * Signed-in shoppers read /store/me/cart from SF4.
 */
export const getCart = cache(async (): Promise<CartView | null> => {
  const ref = await readRef();
  return ref ? load(ref) : null;
});

/** The number of items in the cart (the header count): the sum of quantities, 0 without a cart. */
export async function cartCount(): Promise<number> {
  return (await getCart())?.lines.reduce((n, l) => n + l.qty, 0) ?? 0;
}

type Sent = { response: Response; error?: unknown };

/**
 * Sends one cart change (Server Actions only): null when it worked, else the sentence to show. A 404 or 409
 * cart_closed drops the cookie and gives CART_RESET; a 409 concurrency (another change at the same moment) is
 * retried once, as the API asks.
 */
async function send(call: () => Promise<Sent>): Promise<string | null> {
  for (let attempt = 0; ; attempt++) {
    let res: Sent;
    try {
      res = await call();
    } catch (e) {
      return failureView(e).message; // the API can't be reached
    }
    if (res.response.ok) {
      // A change that leaves the cookie alone wouldn't re-render the layout, so the header's count would lag.
      (await import("next/cache")).refresh();
      return null;
    }
    const code = (res.error as { code?: string } | undefined)?.code;
    if (res.response.status === 404 || code === "cart_closed") {
      await dropCart();
      return CART_RESET;
    }
    if (code === "concurrency" && attempt === 0) continue;
    const failure = failureView(new ApiError(res.response.status, res.error));
    return Object.values(failure.fields)[0] ?? failure.message;
  }
}

/** Runs `change` against the cart behind the cookie; CART_RESET when there is no cookie. */
async function change(call: (ref: Ref) => Promise<Sent>): Promise<string | null> {
  const ref = await readRef();
  return ref ? send(() => call(ref)) : CART_RESET;
}

/**
 * Adds `qty` of a variant: creates the guest cart on first use (or when the cookie's cart is gone or closed, replacing
 * the cookie), then puts current + qty, since the API's PUT sets a quantity. Two adds at the same instant can lose one.
 */
export async function addToCart(variantId: string, qty: number): Promise<string | null> {
  let ref = await readRef();
  let current = 0;
  try {
    const cart = ref && (await load(ref));
    if (cart) current = cart.lines.find((l) => l.variantId === variantId)?.qty ?? 0;
    else {
      const res = await api().POST("/store/carts");
      if (!res.response.ok) throw new ApiError(res.response.status, res.error);
      ref = { id: res.data!.id!, token: res.data!.token };
      await writeRef(ref);
    }
  } catch (e) {
    return failureView(e).message;
  }
  const r = ref!;
  return send(() => api().PUT("/store/carts/{id}/lines/{variantId}", { ...guest(r, { variantId }), body: { qty: current + qty } }));
}

/** Sets a line's quantity; 0 removes it. */
export const setQty = (variantId: string, qty: number) =>
  change((r) => api().PUT("/store/carts/{id}/lines/{variantId}", { ...guest(r, { variantId }), body: { qty } }));

/** Applies a discount code (the view reports an unusable one in discountError), or removes it with null. */
export const setDiscount = (code: string | null) =>
  change((r) =>
    code
      ? api().PUT("/store/carts/{id}/discount", { ...guest(r), body: { code } })
      : api().DELETE("/store/carts/{id}/discount", guest(r)),
  );

/** Sets the delivery state for the GST preview, or clears it with null. */
export const setState = (stateCode: string | null) =>
  change((r) =>
    stateCode
      ? api().PUT("/store/carts/{id}/state", { ...guest(r), body: { stateCode } })
      : api().DELETE("/store/carts/{id}/state", guest(r)),
  );

/** A guest checkout's body (docs/STOREFRONT.md "Checkout"); SF4 adds `addressId` for a saved address. */
export type CheckoutBody = {
  email: string;
  address: { fullName: string; phone: string; line1: string; line2: string | null; city: string; stateCode: string; pincode: string };
  paymentMethod: string;
  buyerGstin: string | null;
};

/**
 * Places the order from the guest cart behind the cookie (POST …/checkout): null without a cookie, otherwise the
 * answer as sent ({ response, data, error }), for the caller to map. Throws when the API can't be reached.
 */
export async function checkoutCart(body: CheckoutBody) {
  const ref = await readRef();
  // The generated request type marks every field required (label, addressId); the API takes them as absent.
  return ref ? api().POST("/store/carts/{id}/checkout", { ...guest(ref), body: body as never }) : null;
}

/** Progress towards free delivery, or null when the store has no threshold (`over` 0). */
export function freeDeliveryProgress(subtotalAfterDiscount: number, over: number): { fraction: number; remaining: number } | null {
  if (!(over > 0)) return null;
  return {
    fraction: Math.min(1, Math.max(0, subtotalAfterDiscount / over)),
    remaining: Math.max(0, Math.round((over - subtotalAfterDiscount) * 100) / 100),
  };
}

const LINE_ERRORS: Record<string, string> = {
  not_found: "No longer sold. Remove it to check out",
  inactive: "No longer on sale. Remove it to check out",
  out_of_stock: "Out of stock. Remove it to check out",
  insufficient_stock: "Not enough left for this quantity. Lower it to check out",
};

const DISCOUNT_ERRORS: Record<string, string> = {
  not_found: "That code doesn't exist",
  inactive: "That code isn't active",
  not_started: "That code can't be used yet",
  expired: "That code has expired",
  used_up: "That code has been used up",
  min_subtotal: "Add more to your cart to use this code",
};

const pick = (map: Record<string, string>, code: string, fallback: string) => (Object.hasOwn(map, code) ? map[code] : fallback);

/** One plain sentence for a cart line's `error`. */
export const lineErrorMessage = (code: string) => pick(LINE_ERRORS, code, "Can't be bought right now. Remove it to check out");

/** One plain sentence for the cart's `discountError`. */
export const discountErrorMessage = (code: string) => pick(DISCOUNT_ERRORS, code, "That code can't be used");
