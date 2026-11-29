import type { components } from "@/lib/schema";

export type OrderStatus = components["schemas"]["OrderStatus"];
export type PaymentStatus = components["schemas"]["PaymentStatus"];

/** How the order and customer screens show each status (a StatusDot tone plus words). */
export const STATUS_TONE = { Pending: "warn", Confirmed: "success", Shipped: "success", Delivered: "success", Cancelled: "idle" } as const;
export const PAYMENT: Record<PaymentStatus, { tone: "success" | "warn" | "idle"; label: string }> = {
  Unpaid: { tone: "warn", label: "Unpaid" },
  PartiallyPaid: { tone: "warn", label: "Partially paid" },
  Paid: { tone: "success", label: "Paid" },
  PartiallyRefunded: { tone: "idle", label: "Partially refunded" },
  Refunded: { tone: "idle", label: "Refunded" },
};

/** Payment methods staff record (the API takes free text; these are the ones offered). */
export const METHODS = [
  { value: "UPI", label: "UPI" },
  { value: "COD", label: "Cash on delivery" },
  { value: "BankTransfer", label: "Bank transfer" },
  { value: "Cash", label: "Cash" },
];
export const methodLabel = (m: string) => METHODS.find((x) => x.value === m)?.label ?? m;
