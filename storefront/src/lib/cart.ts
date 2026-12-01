import "server-only";
import { cache } from "react";
// The .ts extension lets the unit tests (plain Node) load this file; Next resolves it the same.
import { api, ApiError, failureView } from "./api.ts";
import type { components } from "./schema";
import { getSession } from "./session.ts";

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
/** What a signed-in customer's cart change says when the API no longer takes their token (401). */
export const SIGNED_OUT = "Your session has ended. Sign in again to change your cart";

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
 * Where cart calls go: the signed-in customer's cart (/store/me/cart, api() adds the Bearer token), or the guest cart
 * behind the cookie (with its X-Cart-Token). The operations are the same under both (docs/STOREFRONT.md "Operations").
 */
type Target = { path: string; headers: Record<string, string> };
const mine: Target = { path: "/store/me/cart", headers: {} };
const guest = (ref: Ref): Target => ({ path: `/store/carts/${ref.id}`, headers: { "X-Cart-Token": ref.token } });

/** The cart this request works on: the customer's when signed in, else the guest cart behind the cookie, else null. */
async function target(): Promise<Target | null> {
  if (await getSession()) return mine;
  const ref = await readRef();
  return ref && guest(ref);
}

type Sent = { data?: unknown; error?: unknown; response: Response };
type Method = "GET" | "PUT" | "POST" | "DELETE";
/** One cart call. The paths are built above, so they go through openapi-fetch untyped (as in orders.ts). */
const call = (method: Method, t: Target, suffix = "", body?: unknown, bearer?: string): Promise<Sent> =>
  (api(undefined, bearer) as unknown as Record<Method, (path: never, init: never) => Promise<Sent>>)[method](
    `${t.path}${suffix}` as never,
    { headers: t.headers, body } as never,
  );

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

/**
 * The cart at `t`, or null when the API no longer has it (404), it is closed (Converted, Merged), or the customer's
 * token isn't taken (401, a session the proxy couldn't refresh; 403, a staff token). Throws on other failures,
 * a guest cart's 401 and 403 included.
 */
async function load(t: Target): Promise<CartView | null> {
  const res = await call("GET", t);
  const { status } = res.response;
  // A guest cart's 401 or 403 means the shop's key is wrong, not that the cart is empty.
  if (status === 404 || (t === mine && (status === 401 || status === 403))) return null;
  if (!res.response.ok) throw new ApiError(res.response.status, res.error);
  const cart = view(res.data as components["schemas"]["CartView"]);
  return cart.status === "Active" ? cart : null;
}

/**
 * The cart: a signed-in customer's (/store/me/cart, which the API creates on first use), or the guest cart; null
 * without either, with a cookie that isn't valid JSON, or when the guest cart is gone or closed. Never creates a
 * guest cart and never writes the cookie (pages can't); the next change replaces a bad one. Once per request.
 */
export const getCart = cache(async (): Promise<CartView | null> => {
  const t = await target();
  return t ? load(t) : null;
});

/** The number of items in the cart (the header count): the sum of quantities, 0 without a cart. */
export async function cartCount(): Promise<number> {
  return (await getCart())?.lines.reduce((n, l) => n + l.qty, 0) ?? 0;
}

/**
 * Sends one cart change (Server Actions only): null when it worked, else the sentence to show. A 404 or 409
 * cart_closed drops the cookie and gives CART_RESET; a 401 (a customer's dead token) gives SIGNED_OUT; a 409
 * concurrency (another change at the same moment) is retried once, as the API asks.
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
    if (res.response.status === 401) return SIGNED_OUT;
    if (res.response.status === 404 || code === "cart_closed") {
      await dropCart();
      return CART_RESET;
    }
    if (code === "concurrency" && attempt === 0) continue;
    const failure = failureView(new ApiError(res.response.status, res.error));
    return Object.values(failure.fields)[0] ?? failure.message;
  }
}

/** Runs one change against this request's cart (target()); CART_RESET when there is none. */
async function change(method: Method, suffix: string, body?: unknown): Promise<string | null> {
  const t = await target();
  return t ? send(() => call(method, t, suffix, body)) : CART_RESET;
}

/**
 * Adds `qty` of a variant: to the customer's cart when signed in; otherwise creates the guest cart on first use (or
 * when the cookie's cart is gone or closed, replacing the cookie). Then puts current + qty, since the API's PUT sets a
 * quantity. Two adds at the same instant can lose one.
 */
export async function addToCart(variantId: string, qty: number): Promise<string | null> {
  if (!isVariantId(variantId)) return BAD_ITEM;
  let t = await target();
  let current = 0;
  try {
    const cart = t && (await load(t));
    if (cart) current = cart.lines.find((l) => l.variantId === variantId)?.qty ?? 0;
    else if (t !== mine) {
      const res = await api().POST("/store/carts");
      if (!res.response.ok) throw new ApiError(res.response.status, res.error);
      const ref = { id: res.data!.id!, token: res.data!.token };
      await writeRef(ref);
      t = guest(ref);
    }
  } catch (e) {
    return failureView(e).message;
  }
  const to = t!;
  return send(() => call("PUT", to, `/lines/${encodeURIComponent(variantId)}`, { qty: current + qty }));
}

/** A variant id as the API makes them (a GUID); anything else never goes into an API path. */
export const isVariantId = (id: string) => /^[0-9a-f-]{36}$/i.test(id);
const BAD_ITEM = "That item isn't available";

/** Sets a line's quantity; 0 removes it. */
export const setQty = (variantId: string, qty: number) =>
  isVariantId(variantId) ? change("PUT", `/lines/${encodeURIComponent(variantId)}`, { qty }) : Promise.resolve(BAD_ITEM);

/** Applies a discount code (the view reports an unusable one in discountError), or removes it with null. */
export const setDiscount = (code: string | null) => (code ? change("PUT", "/discount", { code }) : change("DELETE", "/discount"));

/** Sets the delivery state for the GST preview, or clears it with null. */
export const setState = (stateCode: string | null) => (stateCode ? change("PUT", "/state", { stateCode }) : change("DELETE", "/state"));

/** A checkout's body (docs/STOREFRONT.md "Checkout"): a typed `address`, or a signed-in customer's saved `addressId`. */
export type CheckoutBody = {
  email: string;
  address?: { fullName: string; phone: string; line1: string; line2: string | null; city: string; stateCode: string; pincode: string };
  addressId?: string;
  paymentMethod: string;
  buyerGstin: string | null;
  card?: { cardNumber: string; expiry: string; cvc: string; name: string };
};

/**
 * Places the order from this request's cart (POST …/checkout): the customer's when signed in, else the guest cart
 * behind the cookie; null without either. Otherwise the answer as sent ({ response, data, error }), for the caller
 * to map. Throws when the API can't be reached.
 */
export async function checkoutCart(body: CheckoutBody) {
  const t = await target();
  return t ? call("POST", t, "/checkout", body) : null;
}

/**
 * At sign-in (spec §7.4): merges the guest cart behind the cookie into the customer's cart, with the token sign-in
 * has just been given, then drops the cookie, a bad one included. A failed merge (the guest cart gone, closed or
 * unreachable) never blocks sign-in. Server Actions only.
 */
export async function mergeGuestCart(bearer: string) {
  if (!(await jar()).has(COOKIE)) return;
  const ref = await readRef();
  try {
    if (ref) await call("POST", mine, "/merge", { cartId: ref.id, token: ref.token }, bearer);
  } catch {
    // the guest lines are lost; the customer's own cart is untouched
  }
  await dropCart();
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
