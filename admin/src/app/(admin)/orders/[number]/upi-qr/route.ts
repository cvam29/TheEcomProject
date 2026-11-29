import { api } from "@/lib/api";

/**
 * The order's UPI QR code (an SVG the API renders for the balance due), for the Payments tab's <img>. The browser
 * fetches it from here, so the API key and the staff token stay on the server. 404 when nothing is due by UPI.
 */
export async function GET(_req: Request, ctx: RouteContext<"/orders/[number]/upi-qr">) {
  const { number } = await ctx.params;
  if (!/^[A-Za-z0-9-]{1,32}$/.test(number)) return new Response(null, { status: 404 }); // same scope as invoice.pdf
  const { data, response } = await api().GET("/admin/orders/{number}/upi-qr.svg", { params: { path: { number } }, parseAs: "text" });
  if (!response.ok || !data) return new Response(null, { status: response.status === 401 || response.status === 403 ? response.status : 404 });
  return new Response(data, {
    headers: {
      "Content-Type": "image/svg+xml",
      "Cache-Control": "private, no-store", // the amount changes with every payment
      "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'", // inert if opened on its own
      "X-Content-Type-Options": "nosniff",
    },
  });
}
