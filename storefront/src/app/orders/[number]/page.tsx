import type { Metadata } from "next";
import { notFound, unstable_rethrow } from "next/navigation";
import { Failure } from "@/components/failure";
import { OrderView } from "@/components/order-view";
import { failureView } from "@/lib/api";
import { getOrder } from "@/lib/orders";

export const metadata: Metadata = { title: "Your order", robots: { index: false } };

/**
 * The guest order page, `/orders/{number}?token=…`: the link the confirmation and status emails use
 * (Store__StorefrontUrl). Without the token, or with a wrong one, it is the plain not-found page.
 */
export default async function OrderPage({ params, searchParams }: PageProps<"/orders/[number]">) {
  const [{ number }, sp] = await Promise.all([params, searchParams]);
  const token = typeof sp.token === "string" ? sp.token : "";
  if (!token) notFound();
  let order;
  try {
    order = await getOrder(number, token);
  } catch (e) {
    unstable_rethrow(e);
    return <Failure view={failureView(e)} retry={`/orders/${encodeURIComponent(number)}?token=${encodeURIComponent(token)}`} />;
  }
  if (!order) notFound();
  return <OrderView order={order} basePath={`/orders/${encodeURIComponent(number)}`} guest={{ token }} placed={sp.placed === "1"} paid={sp.paid === "1"} />;
}
