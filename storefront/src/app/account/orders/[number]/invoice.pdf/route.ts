import { orderPath, passFile } from "@/lib/orders";

/** The customer's invoice PDF, passed through from the API with their session's token. 404 until shipped, or for another customer's order. */
export async function GET(_: Request, ctx: RouteContext<"/account/orders/[number]/invoice.pdf">) {
  return passFile(orderPath((await ctx.params).number, undefined, "/invoice.pdf"));
}
