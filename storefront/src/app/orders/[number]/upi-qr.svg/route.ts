import type { NextRequest } from "next/server";
import { orderPath, passFile } from "@/lib/orders";

/** The guest's UPI QR code for the balance, passed through from the API. 404 without the token, or when nothing is due by UPI. */
export async function GET(req: NextRequest, ctx: RouteContext<"/orders/[number]/upi-qr.svg">) {
  const { number } = await ctx.params;
  const token = req.nextUrl.searchParams.get("token");
  return token ? passFile(orderPath(number, token, "/upi-qr.svg")) : new Response(null, { status: 404 });
}
