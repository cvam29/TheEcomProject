import type { Metadata } from "next";
import { notFound, redirect, unstable_rethrow } from "next/navigation";
import { Failure } from "@/components/failure";
import { OrderView } from "@/components/order-view";
import { ApiError, failureView } from "@/lib/api";
import { getOrder } from "@/lib/orders";

export const metadata: Metadata = { title: "Your order", robots: { index: false } };

/**
 * The signed-in customer's order page (spec §7.1): the guest's page without the token, so the file links and Cancel
 * go through /store/me/orders. Another customer's order, or a number that isn't one, is the not-found page.
 */
export default async function AccountOrderPage({ params, searchParams }: PageProps<"/account/orders/[number]">) {
  const [{ number }, sp] = await Promise.all([params, searchParams]);
  const path = `/account/orders/${encodeURIComponent(number)}`;
  let order;
  try {
    order = await getOrder(number);
  } catch (e) {
    unstable_rethrow(e);
    if (!(e instanceof ApiError && e.status === 401)) return <Failure view={failureView(e)} retry={path} />;
    redirect(`/login?next=${encodeURIComponent(path)}`); // a session the API no longer takes
  }
  if (!order) notFound();
  return <OrderView order={order} basePath={path} placed={sp.placed === "1"} paid={sp.paid === "1"} />;
}
