import "server-only";
import { api, ApiError, failureView } from "./api.ts";
import { store } from "@/content/store";

/** An order line as the order detail gives it (docs/STOREFRONT.md "Order page"). */
export type OrderLine = {
  variantId: string;
  productName: string;
  variantName: string;
  unitPrice: number;
  quantity: number;
  lineTotal: number;
  productSlug: string;
  image: string | null;
  options: Record<string, string>;
};

export type OrderStatus = "Pending" | "Confirmed" | "Shipped" | "Delivered" | "Cancelled";

/** The order detail (OrderDetail in docs/STOREFRONT.md); the fields the order page shows. */
export type Order = {
  number: string;
  createdAt: string;
  email: string;
  status: OrderStatus;
  paymentStatus: string;
  paymentMethod: string;
  lines: OrderLine[];
  subtotal: number;
  discountCode: string | null;
  discountTotal: number;
  shippingTotal: number;
  total: number;
  amountPaid: number;
  amountRefunded: number;
  balanceDue: number;
  shippingAddress: { fullName: string; phone: string; line1: string; line2: string | null; city: string; stateCode: string; pincode: string };
  buyerGstin: string | null;
  tax: { taxableTotal: number; cgstTotal: number; sgstTotal: number; igstTotal: number } | null;
  upiLink: string | null;
  invoice: { number: string; date: string; kind: string } | null;
};

/** The payment methods' names and the line under each at checkout (the API's `paymentMethods` values). */
export const PAYMENT_METHODS: Record<string, { name: string; help: string }> = {
  UPI: { name: "UPI", help: "Scan a QR code or pay in your UPI app after you place the order" },
  COD: { name: "Cash on delivery", help: "Pay the courier in cash when the order arrives" },
  BankTransfer: { name: "Bank transfer", help: "We show our account details on the order page. The order ships when the money arrives" },
  Online: { name: "Card (test payment)", help: "Pay by card on the next page. This is a test: no money moves" },
};
export const paymentName = (method: string) => PAYMENT_METHODS[method]?.name ?? method;

/**
 * The API path of an order (or of one of its files, `suffix`): the guest route with `?token=`, or the signed-in
 * customer's route without one (api() adds the session's Bearer token). Null for a number that isn't all digits,
 * which every caller treats as not found: order numbers are digits, and "." or ".." would otherwise be resolved as
 * dot segments into another API route.
 */
export function orderPath(number: string, token?: string, suffix = ""): string | null {
  if (!/^\d+$/.test(number)) return null;
  return token ? `/store/orders/${number}${suffix}?token=${encodeURIComponent(token)}` : `/store/me/orders/${number}${suffix}`;
}

// The order routes' paths and query are built above, so they go through openapi-fetch untyped.
type Untyped = { GET: (path: never, init?: never) => Promise<Sent>; POST: (path: never, init?: never) => Promise<Sent> };
type Sent = { data?: unknown; error?: unknown; response: Response };
const raw = () => api() as unknown as Untyped;

/** The order, or null when the API says 404 (a wrong number or token look the same). Throws on other failures. */
export async function getOrder(number: string, token?: string): Promise<Order | null> {
  const path = orderPath(number, token);
  if (!path) return null;
  const res = await raw().GET(path as never);
  if (res.response.status === 404) return null;
  if (!res.response.ok) throw new ApiError(res.response.status, res.error);
  return res.data as Order;
}

export const ORDER_STATUSES: OrderStatus[] = ["Pending", "Confirmed", "Shipped", "Delivered", "Cancelled"];

export type OrderSummary = { number: string; createdAt: string; status: OrderStatus; paymentStatus: string; total: number; balanceDue: number; itemCount: number };
export type OrderPage = { items: OrderSummary[]; total: number; page: number; pageSize: number };

/** The signed-in customer's orders, newest first, of one status or all (docs/STOREFRONT.md "Customer account"). Throws on failure. */
export async function getOrders(status: OrderStatus | null, page: number): Promise<OrderPage> {
  const res = await api().GET("/store/me/orders", { params: { query: { status: status ?? undefined, page } } });
  if (!res.response.ok) throw new ApiError(res.response.status, res.error);
  const data = res.data as unknown as OrderPage;
  return { ...data, items: data.items.map((o) => ({ ...o, total: Number(o.total), balanceDue: Number(o.balanceDue), itemCount: Number(o.itemCount) })) };
}

const CANCEL_REFUSED: Record<string, string> = {
  invalid_transition: `This order is already being prepared. Write to ${store.legal.email} to cancel it`,
  money_held: `A payment is recorded on this order. Write to ${store.legal.email} to cancel it and get a refund`,
  concurrency: "This order changed while you were cancelling it. Reload the page and try again",
};

/** Cancels a Pending order that holds no money: null when it worked, else the sentence to show. */
export async function cancelOrder(number: string, token?: string): Promise<string | null> {
  const path = orderPath(number, token, "/cancel");
  if (!path) return failureView({ status: 404 }).message;
  let res: Sent;
  try {
    res = await raw().POST(path as never);
  } catch (e) {
    return failureView(e).message;
  }
  if (res.response.ok) return null;
  const code = (res.error as { code?: string } | undefined)?.code ?? "";
  if (Object.hasOwn(CANCEL_REFUSED, code)) return CANCEL_REFUSED[code];
  return failureView(new ApiError(res.response.status, res.error)).message;
}

export type Card = { cardNumber: string; expiry: string; cvc: string; name: string };
export type PayRefused = { error: string; errors: Record<string, string> };

/**
 * Pays an Online order's balance with the test card: null when it worked, else the sentence to show and the API's
 * message per field. The card goes only to the API; it is never logged here (failureView logs a status, nothing else).
 */
export async function payOrder(number: string, token: string | undefined, card: Card): Promise<PayRefused | null> {
  const path = orderPath(number, token, "/pay");
  if (!path) return { error: failureView({ status: 404 }).message, errors: {} };
  let res: Sent;
  try {
    res = await raw().POST(path as never, { body: card } as never);
  } catch (e) {
    return { error: failureView(e).message, errors: {} };
  }
  if (res.response.ok) return null;
  const failure = failureView(new ApiError(res.response.status, res.error));
  return { error: failure.message, errors: failure.fields };
}

/**
 * A Route Handler's answer for one of the API's order files (the invoice PDF, the UPI QR SVG), streamed through with
 * its type, since the browser has no key. A 404 stays 404 (as does a null path, see orderPath); other failures keep
 * their status, without a body.
 */
export async function passFile(apiPath: string | null): Promise<Response> {
  if (!apiPath) return new Response(null, { status: 404 });
  let res: Sent;
  try {
    res = await raw().GET(apiPath as never, { parseAs: "stream" } as never);
  } catch {
    return new Response(null, { status: 502 });
  }
  if (!res.response.ok) return new Response(null, { status: res.response.status });
  const headers = new Headers({ "Cache-Control": "private, no-store" });
  for (const h of ["content-type", "content-disposition", "content-length"]) {
    const v = res.response.headers.get(h);
    if (v) headers.set(h, v);
  }
  return new Response(res.response.body, { status: 200, headers });
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** 30 Nov 2026, in India's time zone for a timestamp (a plain yyyy-mm-dd date is taken as it is). */
export function shortDate(value: string): string {
  const plain = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (plain) return `${Number(plain[3])} ${MONTHS[Number(plain[2]) - 1]} ${plain[1]}`;
  const parts = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", day: "numeric", month: "numeric", year: "numeric" }).formatToParts(new Date(value));
  const part = (t: string) => Number(parts.find((p) => p.type === t)?.value);
  return `${part("day")} ${MONTHS[part("month") - 1]} ${part("year")}`;
}
