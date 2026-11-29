import { clsx, type ClassValue } from "clsx"
import { twMerge } from "tailwind-merge"

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

/** First letters of the first two words, upper-cased ("Demo Store" -> "DS"). */
export const initials = (name: string) =>
  name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join("");

/** A price in the store's currency, Indian grouping, paise only when there are any ("₹2,499", "₹99.50"). */
export const money = (amount: number | string, currency = "INR") =>
  new Intl.NumberFormat("en-IN", { style: "currency", currency, minimumFractionDigits: Number(amount) % 1 ? 2 : 0 }).format(Number(amount));
