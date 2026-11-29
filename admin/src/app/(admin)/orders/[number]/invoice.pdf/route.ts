import { api } from "@/lib/api";
import { can, fetchMe } from "@/lib/auth";

/**
 * The order's invoice PDF, streamed from the API through the server `api()`, so the API key and the staff token stay on the
 * server. Needs a staff session with orders.view; the number is checked and URL-encoded, so this is not an open proxy.
 * The API's `attachment; filename="{Number}.pdf"` goes through untouched. 404 until the order has shipped.
 */
export async function GET(_req: Request, ctx: RouteContext<"/orders/[number]/invoice.pdf">) {
  const { number } = await ctx.params;
  const { me } = await fetchMe();
  if (!me) return new Response(null, { status: 401 });
  if (!can(me, ["orders.view", "orders.manage"])) return new Response(null, { status: 403 });
  if (!/^[A-Za-z0-9-]{1,32}$/.test(number)) return new Response(null, { status: 404 });

  const { data, response } = await api().GET("/admin/orders/{number}/invoice.pdf", { params: { path: { number } }, parseAs: "stream" });
  if (!response.ok || !data) return new Response(null, { status: response.status === 401 || response.status === 403 ? response.status : 404 });
  return new Response(data, {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": response.headers.get("Content-Disposition") ?? `attachment; filename="${encodeURIComponent(number)}.pdf"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
