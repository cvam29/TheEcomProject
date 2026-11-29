import { clsx, type ClassValue } from "clsx"
import { twMerge } from "tailwind-merge"

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

/** First letters of the first two words, upper-cased ("Demo Store" -> "DS"). */
export const initials = (name: string) =>
  name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join("");

/** A price in the store's currency, Indian grouping, paise only when there are any ("₹2,499", "₹99.50"). */
export const money = (amount: number | string, currency = "INR", exact = false) =>
  new Intl.NumberFormat("en-IN", { style: "currency", currency, minimumFractionDigits: exact || Number(amount) % 1 ? 2 : 0 }).format(Number(amount));

const IST = "Asia/Kolkata";
const istDay = new Intl.DateTimeFormat("en-GB", { timeZone: IST, day: "numeric", month: "short", year: "numeric" });
const istStamp = new Intl.DateTimeFormat("en-GB", { timeZone: IST, day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit", hour12: true });

/** A moment as an Indian Standard Time date ("28 Nov 2026"); the store works in IST whatever the server's zone. */
export const istDate = (iso: string) => istDay.format(new Date(iso));

/** A moment as an IST date and time ("28 Nov 2026, 2:14 pm"). */
export const istDateTime = (iso: string) => istStamp.format(new Date(iso)).replace(/\b(am|pm)\b/i, (m) => m.toLowerCase());

/** The IST calendar day of a moment as yyyy-MM-dd, the value of an `<input type="date">`. */
export const istInputDate = (iso: string) => new Date(iso).toLocaleDateString("en-CA", { timeZone: IST });
