"use server";

import { redirect } from "next/navigation";
import { api, formError } from "@/lib/api";
import { withFlash, type Flash } from "@/lib/flash";
import type { components } from "@/lib/schema";

/** A form's result: the error to show (on `field` when it names one) and what was posted, so the form keeps it. */
export type OrderState = { error?: string; field?: string; values?: Record<string, string> };

const text = (form: FormData, k: string) => String(form.get(k) ?? "").trim();
const orNull = (v: string) => v || null;
const amount = (form: FormData, k: string) => (text(form, k) === "" ? null : Number(text(form, k)));

// Every money or status change can lose a race (409 concurrency) or meet a rule the order has moved past.
const CONFLICT: Record<string, string> = {
  concurrency: "This order changed since you opened it. Reload to see the latest.",
  invalid_transition: "The order's status doesn't allow that any more. Reload to see the latest.",
  money_held: "This order holds money. Cancel it with a refund instead.",
  over_refund: "That's more than the order holds.",
  over_balance: "That's more than the balance due.",
};

function fail(error: unknown, status: number, form: FormData): OrderState {
  const values = Object.fromEntries([...form].filter((e): e is [string, string] => typeof e[1] === "string" && !e[0].startsWith("$")));
  const p = error as { code?: string; title?: string; errors?: Record<string, string[]> } | undefined;
  if (status === 400 && p?.errors) {
    const [key, messages] = Object.entries(p.errors)[0];
    const field = key.split(".").pop()!; // "address.city" and "refund.method" are the form's "city" and "method"
    return { error: messages.join(" "), field: field[0].toLowerCase() + field.slice(1), values };
  }
  if (status === 409 && p?.code && CONFLICT[p.code]) {
    // The amount rules' titles say the limit ("The balance due is ₹1,000.00"), so they follow the plain sentence.
    const detail = p.code === "over_balance" || p.code === "over_refund" ? ` ${p.title}.` : "";
    return { error: CONFLICT[p.code] + detail, values };
  }
  if (status === 404) return { error: "That order or address no longer exists. Reload to see the latest.", values };
  return { ...formError(error, status), values };
}

const done = (number: string, tab: string | null, flash: Flash): never =>
  redirect(withFlash(`/orders/${number}${tab ? `?tab=${tab}` : ""}`, flash));

const path = (number: string) => ({ params: { path: { number } } });

/** Each "Mark as …" button is its own form with a hidden `status`, so the value never depends on the submitter. */
export async function changeStatus(number: string, _: OrderState, form: FormData): Promise<OrderState> {
  const status = text(form, "status") as components["schemas"]["OrderStatus"];
  const { response, error } = await api().PATCH("/admin/orders/{number}/status", { ...path(number), body: { status, note: null } });
  if (!response.ok) return fail(error, response.status, form);
  return done(number, null, "status-changed");
}

/** With money held the cancellation refunds it in the same step; otherwise it is the plain status change. */
export async function cancelOrder(number: string, _: OrderState, form: FormData): Promise<OrderState> {
  const { response, error } = form.has("withRefund")
    ? await api().POST("/admin/orders/{number}/cancel", {
        ...path(number),
        // expectedHeld is what the button said ("Cancel and refund ₹X"): if more money landed since, the API refuses (409).
        body: { note: null, refund: { method: text(form, "method"), reference: orNull(text(form, "reference")), expectedHeld: amount(form, "expectedHeld") } },
      })
    : await api().PATCH("/admin/orders/{number}/status", { ...path(number), body: { status: "Cancelled", note: null } });
  if (!response.ok) return fail(error, response.status, form);
  return done(number, null, "order-cancelled");
}

export async function recordPayment(number: string, _: OrderState, form: FormData): Promise<OrderState> {
  const { response, error } = await api().POST("/admin/orders/{number}/payments", {
    ...path(number),
    body: {
      method: text(form, "method"),
      amount: amount(form, "amount"),
      result: text(form, "result") === "Failed" ? "Failed" : "Successful",
      reference: orNull(text(form, "reference")),
      note: null,
    },
  });
  if (!response.ok) return fail(error, response.status, form);
  return done(number, "payments", "payment-recorded");
}

export async function recordRefund(number: string, _: OrderState, form: FormData): Promise<OrderState> {
  const { response, error } = await api().POST("/admin/orders/{number}/refunds", {
    ...path(number),
    body: { amount: amount(form, "amount"), method: text(form, "method"), reference: orNull(text(form, "reference")), note: null },
  });
  if (!response.ok) return fail(error, response.status, form);
  return done(number, "payments", "refund-recorded");
}

/** A saved address (`addressId`, from the picker) or the typed one. */
export async function changeAddress(number: string, _: OrderState, form: FormData): Promise<OrderState> {
  const addressId = text(form, "addressId");
  const body = addressId
    ? { addressId, address: null }
    : {
        addressId: null,
        address: {
          label: null,
          fullName: text(form, "fullName"),
          phone: text(form, "phone"),
          line1: text(form, "line1"),
          line2: orNull(text(form, "line2")),
          city: text(form, "city"),
          stateCode: text(form, "stateCode"),
          pincode: text(form, "pincode"),
        },
      };
  const { response, error } = await api().PUT("/admin/orders/{number}/shipping-address", { ...path(number), body });
  if (!response.ok) return fail(error, response.status, form);
  return done(number, "shipping", "address-saved");
}

/** Notes are append-only: there is no edit or delete. */
export async function addNote(number: string, _: OrderState, form: FormData): Promise<OrderState> {
  const { response, error } = await api().POST("/admin/orders/{number}/notes", { ...path(number), body: { text: text(form, "text") } });
  if (!response.ok) return fail(error, response.status, form);
  return done(number, null, "note-added");
}
