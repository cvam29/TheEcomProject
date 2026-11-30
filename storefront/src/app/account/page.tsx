import type { Metadata } from "next";
import Link from "next/link";
import { redirect, unstable_rethrow } from "next/navigation";
import { AccountHead } from "@/components/account-head";
import { Failure } from "@/components/failure";
import { PageEnter } from "@/components/motion/page-enter";
import { getEmail } from "@/lib/account";
import { ApiError, failureView } from "@/lib/api";
import { inr } from "@/lib/money";
import { getOrders, ORDER_STATUSES, shortDate, type OrderSummary } from "@/lib/orders";

export const metadata: Metadata = { title: "Your account", robots: { index: false } };

const PAID: Record<string, string> = { Unpaid: "unpaid", PartiallyPaid: "part paid", Paid: "paid", PartiallyRefunded: "part refunded", Refunded: "refunded" };
const payment = (o: OrderSummary) =>
  o.status === "Cancelled" && o.paymentStatus === "Unpaid" ? "nothing owed" : (PAID[o.paymentStatus] ?? o.paymentStatus.toLowerCase());
const tone = (o: OrderSummary) => (o.status === "Cancelled" ? "off" : o.status === "Pending" ? "warn" : "");

/**
 * Spec §7.1 /account: the customer's orders, newest first, filtered by status (links, so no JavaScript is needed),
 * a page at a time. Guest orders placed with the same email aren't the account's, and the API doesn't list them.
 */
export default async function AccountPage({ searchParams }: PageProps<"/account">) {
  const sp = await searchParams;
  const status = ORDER_STATUSES.find((s) => s === sp.status) ?? null;
  const page = Math.min(1000, Math.max(1, Math.floor(Number(sp.page)) || 1)); // a huge page would be a 400 from the API
  const query = (p: number) => new URLSearchParams({ ...(status && { status }), ...(p > 1 && { page: String(p) }) }).toString();
  const href = (p: number) => (query(p) ? `/account?${query(p)}` : "/account");
  let data;
  try {
    const [email, orders] = await Promise.all([getEmail(), getOrders(status, page)]);
    data = { email, orders };
  } catch (e) {
    unstable_rethrow(e);
    if (!(e instanceof ApiError && e.status === 401)) return <Failure view={failureView(e)} retry={href(page)} />;
    data = { email: null, orders: null };
  }
  const { email, orders } = data;
  if (email === null || orders === null) redirect(`/login?next=${encodeURIComponent(href(page))}`); // a session the API no longer takes
  const older = orders.total > page * orders.pageSize;

  return (
    <PageEnter className="wrap stack">
      <AccountHead email={email} tab="orders" />
      <nav className="chips" aria-label="Filter orders by status">
        <Link href="/account" aria-current={status ? undefined : "page"}>
          All
        </Link>
        {ORDER_STATUSES.map((s) => (
          <Link key={s} href={`/account?status=${s}`} aria-current={s === status ? "page" : undefined}>
            {s}
          </Link>
        ))}
      </nav>
      {orders.items.length === 0 ? (
        <p className="muted">{status ? `No ${status.toLowerCase()} orders` : "No orders yet"}</p>
      ) : (
        <div className="olist">
          {orders.items.map((o) => (
            <Link key={o.number} href={`/account/orders/${o.number}`}>
              <b>Order {o.number}</b>
              <b>{inr(o.total)}</b>
              <span className="small muted">
                {shortDate(o.createdAt)}, {o.itemCount} {o.itemCount === 1 ? "item" : "items"}
              </span>
              <span className={`small dot ${tone(o)}`}>
                {o.status}, {payment(o)}
              </span>
            </Link>
          ))}
        </div>
      )}
      {(page > 1 || older) && (
        <div className="row">
          {page > 1 && (
            <Link className="btn ghost sm" href={href(page - 1)}>
              Newer orders
            </Link>
          )}
          {older && (
            <Link className="btn ghost sm" href={href(page + 1)}>
              Older orders
            </Link>
          )}
        </div>
      )}
    </PageEnter>
  );
}
