import "server-only";

// Indian digit grouping (12,34,567). Prices from the API include GST.
const whole = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 });
const paise = new Intl.NumberFormat("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** ₹12,34,567: no decimals when the amount is whole, otherwise two. */
export const inr = (n: number) => "₹" + (Number.isInteger(n) ? whole : paise).format(n);

/** ₹1,125.50: always two decimals (tax lines). */
export const inr2 = (n: number) => "₹" + paise.format(n);
