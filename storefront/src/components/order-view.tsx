import type { CSSProperties } from "react";
import { store, tintFor } from "@/content/store";
import { getStates } from "@/lib/catalog";
import { inr } from "@/lib/money";
import { paymentName, shortDate, type Order } from "@/lib/orders";
import { Bill } from "./bill";
import { CancelOrder } from "./cancel-order";
import { DropParam } from "./drop-param";
import { PageEnter } from "./motion/page-enter";
import { Notice } from "./notice";
import { PayOnline } from "./pay-online";
import { ProductImage } from "./product-image";
import { Steps } from "./steps";

export type MiniLine = { key: string; name: string; variantName: string; qty: number; total: number; image: string | null; options: Record<string, string> };

/** The short item list of the checkout summary and the order page: tile, name, variant and quantity, line total. */
export function MiniLines({ lines }: { lines: MiniLine[] }) {
  return (
    <div className="lines">
      {lines.map((l) => (
        <div key={l.key} className="line sm" style={{ "--c": tintFor(l.options) } as CSSProperties}>
          <span className="shot">
            <ProductImage image={l.image} name={l.name} />
          </span>
          <div className="spread">
            <span>
              <b>{l.name}</b>
              <br />
              <span className="small muted">
                {l.variantName}, qty {l.qty}
              </span>
            </span>
            <span>{inr(l.total)}</span>
          </div>
        </div>
      ))}
    </div>
  );
}

/**
 * How to pay the balance (spec §7.6): the UPI code and link, the bank details, or cash on delivery; "Paid" once nothing
 * is due. Any other case (a UPI order without a link, which is a store set-up gap, or a method added later) names the
 * method and says to write to the store, never "on delivery".
 */
function Payment({ order, files, token }: { order: Order; files: (name: string) => string; token?: string }) {
  const due = order.balanceDue;
  if (order.status === "Cancelled") return null;
  if (due <= 0)
    return (
      <div className="panel">
        <p className="dot">
          <b>Paid.</b> {inr(order.amountPaid)} received by {paymentName(order.paymentMethod)}.
        </p>
      </div>
    );
  if (order.paymentMethod === "UPI" && order.upiLink)
    return (
      <div className="panel stack">
        <h2>Pay {inr(due)} by UPI</h2>
        <div className="upi">
          <div className="qr">
            {/* A Route Handler passing the API's SVG through; next/image adds nothing to a small SVG. */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={files("upi-qr.svg")} alt={`UPI QR code to pay ${inr(due)}`} width={144} height={144} />
          </div>
          <div className="stack">
            <p>Scan the code with any UPI app, or open your app from this phone</p>
            <p>
              <a className="btn" href={order.upiLink}>
                Pay {inr(due)} in a UPI app
              </a>
            </p>
            <p className="small muted">We check payments by hand, usually within a few hours. This page shows “Paid” once we have.</p>
          </div>
        </div>
      </div>
    );
  if (order.paymentMethod === "BankTransfer")
    return (
      <div className="panel stack">
        <h2>Pay {inr(due)} by bank transfer</h2>
        <p>
          {store.bank.name}
          <br />
          Account {store.bank.account}, IFSC {store.bank.ifsc}
          <br />
          Use “Order {order.number}” as the reference.
        </p>
      </div>
    );
  if (order.paymentMethod === "COD")
    return (
      <div className="panel stack tight">
        <h2>Pay {inr(due)} on delivery</h2>
        <p>Keep the cash ready for the courier</p>
      </div>
    );
  if (order.paymentMethod === "Online") return <PayOnline number={order.number} token={token} amount={inr(due)} />;
  return (
    <div className="panel stack tight">
      <h2>
        Pay {inr(due)} by {paymentName(order.paymentMethod)}
      </h2>
      <p>
        Write to <a href={`mailto:${store.legal.email}`}>{store.legal.email}</a> for the payment details
      </p>
    </div>
  );
}

/**
 * The order page's body (spec §7.1, §7.6): progress or the cancelled note, how to pay, items, the invoice once
 * shipped, Cancel while it is allowed, then the summary with the GST split and the address. `basePath` is the
 * page's path (`/orders/1042`, or `/account/orders/1042` in SF4); a `guest` carries the order's token, which the
 * file links and Cancel need, and is told to bookmark the page (a link without `placed`). `placed` shows "Order
 * placed" once: with JavaScript `placed` then leaves the address bar, so a bookmark or reload doesn't repeat it.
 * `paid` does the same for "Payment received" after a test card payment.
 */
export async function OrderView({
  order,
  basePath,
  guest,
  placed = false,
  paid = false,
}: {
  order: Order;
  basePath: string;
  guest?: { token: string };
  placed?: boolean;
  paid?: boolean;
}) {
  const states = await getStates().catch(() => []);
  const files = (name: string) => `${basePath}/${name}${guest ? `?token=${encodeURIComponent(guest.token)}` : ""}`;
  const held = order.amountPaid - order.amountRefunded;
  const cancellable = order.status === "Pending" && held === 0;
  const a = order.shippingAddress;
  const email = store.legal.email;

  return (
    <PageEnter className="wrap stack">
      {placed && (
        <Notice>
          <DropParam name="placed" />
          <p>
            <b>Order placed.</b> We sent the details to {order.email}.
          </p>
        </Notice>
      )}
      {paid && (
        <Notice>
          <DropParam name="paid" />
          <p>
            <b>Payment received. Your order is confirmed.</b> We emailed the details to {order.email}.
          </p>
        </Notice>
      )}
      <div className="stack tight">
        <h1 className="page-t">Order {order.number}</h1>
        <p className="muted">Placed on {shortDate(order.createdAt)}</p>
      </div>
      {order.status === "Cancelled" ? (
        <Notice tone="warn">
          <p>
            <b>This order was cancelled.</b> Nothing is owed on it.
          </p>
        </Notice>
      ) : (
        <Steps status={order.status} />
      )}
      <div className="two">
        <div className="stack">
          <Payment order={order} files={files} token={guest?.token} />
          <div className="panel stack">
            <h2>Items</h2>
            <MiniLines
              lines={order.lines.map((l) => ({
                key: l.variantId,
                name: l.productName,
                variantName: l.variantName,
                qty: l.quantity,
                total: l.lineTotal,
                image: l.image,
                options: l.options,
              }))}
            />
          </div>
          {order.invoice && (
            <div className="panel stack tight">
              <h2>{order.invoice.kind === "Receipt" ? "Receipt" : "Tax invoice"}</h2>
              <p>
                Invoice {order.invoice.number}, dated {shortDate(order.invoice.date)}
              </p>
              <p>
                <a className="btn ghost sm" href={files("invoice.pdf")}>
                  Download invoice (PDF)
                </a>
              </p>
            </div>
          )}
          {cancellable ? (
            <CancelOrder number={order.number} token={guest?.token} />
          ) : (
            order.status !== "Cancelled" &&
            order.status !== "Delivered" && (
              <p className="small muted">
                Need to cancel? This order is already {held > 0 ? "paid" : order.status.toLowerCase()}, so write to{" "}
                <a href={`mailto:${email}`}>{email}</a> and we will sort it out.
              </p>
            )
          )}
        </div>
        <aside className="stack">
          <div className="panel stack">
            <h2>Summary</h2>
            <Bill
              subtotal={order.subtotal}
              discountTotal={order.discountTotal}
              discountCode={order.discountCode}
              shippingTotal={order.shippingTotal}
              total={order.total}
              tax={order.tax}
            />
            <p className="small muted">Payment: {paymentName(order.paymentMethod)}</p>
          </div>
          <div className="panel stack tight">
            <h2>Delivering to</h2>
            <p>
              {a.fullName}
              <br />
              {a.line1}
              {a.line2 && `, ${a.line2}`}
              <br />
              {a.city}, {states.find((s) => s.code === a.stateCode)?.name ?? a.stateCode} {a.pincode}
              <br />
              {a.phone}
            </p>
            {order.buyerGstin && <p className="small">GSTIN {order.buyerGstin}</p>}
          </div>
          {guest && (
            <p className="small muted">
              Bookmark <a className="inline" href={`${basePath}?token=${encodeURIComponent(guest.token)}`}>this page</a>. Without an account, this link is the only way back to
              your order.
            </p>
          )}
        </aside>
      </div>
    </PageEnter>
  );
}
