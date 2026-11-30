import type { NextRequest } from "next/server";
import { orderPath, passFile } from "@/lib/orders";

/** The guest's invoice PDF, passed through from the API (the browser has no key). 404 without the token or until shipped. */
export async function GET(req: NextRequest, ctx: RouteContext<"/orders/[number]/invoice.pdf">) {
  const { number } = await ctx.params;
  const token = req.nextUrl.searchParams.get("token");
  return token ? passFile(orderPath(number, token, "/invoice.pdf")) : new Response(null, { status: 404 });
}
