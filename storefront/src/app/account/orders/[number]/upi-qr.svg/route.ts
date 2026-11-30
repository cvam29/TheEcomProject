import { orderPath, passFile } from "@/lib/orders";

/** The customer's UPI QR code for the balance, passed through from the API. 404 when nothing is due by UPI, or for another customer's order. */
export async function GET(_: Request, ctx: RouteContext<"/account/orders/[number]/upi-qr.svg">) {
  return passFile(orderPath((await ctx.params).number, undefined, "/upi-qr.svg"));
}
