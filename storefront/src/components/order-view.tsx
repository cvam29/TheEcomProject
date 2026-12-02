import { FileText, PackageCheck } from "lucide-react";
import Link from "next/link";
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
import { ProductImage } from "./product-image";
import { ReviewForm } from "./review-form";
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
 * How to pay the balance (spec §7.6): the UPI code and link, the bank details, or cash on delivery; nothing once nothing
 * is due ("Paid" is then the payment line of Your order). Any other case (a UPI order without a link, which is a store
 * set-up gap, or a method added later) names the method and says to write to the store, never "on delivery".
 */
function Payment({ order, files }: { order: Order; files: (name: string) => string }) {
  const due = order.balanceDue;
  if (order.status === "Cancelled" || due <= 0) return null;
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
        <p className="muted">Keep the cash ready for the courier</p>
      </div>
    );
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

/** Delivery and contact, from the help pages: the two a shopper needs after ordering. */
const AFTER_ORDER_HELP = store.help.filter((h) => h.slug === "delivery-and-returns" || h.slug === "contact");

/**
 * The order page's body (spec §7.1, §7.6), one column: the order's heading, progress or the cancelled note, how to pay
 * while money is due, Your order (items, totals, payment), the invoice once shipped, delivery, Cancel while it is
 * allowed, then the way on. `basePath` is the page's path (`/orders/1042`, or `/account/orders/1042` in SF4); a `guest`
 * carries the order's token, which the file links and Cancel need, and is told to bookmark the page (a link without
 * `placed`). `placed` makes the heading the confirmation ("Order confirmed!" once paid, else "Order placed!") once: with
 * JavaScript `placed` then leaves the address bar, so a bookmark or reload shows the plain heading.
 */
export async function OrderView({ order, basePath, guest, placed = false }: { order: Order; basePath: string; guest?: { token: string }; placed?: boolean }) {
  const states = await getStates().catch(() => []);
  const files = (name: string) => `${basePath}/${name}${guest ? `?token=${encodeURIComponent(guest.token)}` : ""}`;
  const held = order.amountPaid - order.amountRefunded;
  const cancellable = order.status === "Pending" && held === 0;
  const paid = order.status !== "Cancelled" && order.balanceDue <= 0;
  const a = order.shippingAddress;
  const email = store.legal.email;
  const items = order.lines.reduce((n, l) => n + l.quantity, 0);
  // One review per product, so two sizes of one product share a single "Rate" box. Names aren't unique, slugs are;
  // lines from before SF0 have no slug and keep a box each.
  const reviewed = new Set(order.reviewedVariantIds ?? []);
  const product = (l: Order["lines"][number]) => l.productSlug || l.variantId;
  const toRate = order.lines.filter((l, i) => order.lines.findIndex((m) => product(m) === product(l)) === i);

  return (
    <PageEnter className="wrap">
      <div className="receipt stack">
        {placed ? (
          <header className="receipt-hero stack tight">
            <DropParam name="placed" />
            <span className="receipt-icon" aria-hidden="true">
              <PackageCheck size={34} strokeWidth={1.75} />
            </span>
            <h1 className="page-t">{paid ? "Order confirmed!" : "Order placed!"}</h1>
            <p className="muted">
              Thanks {a.fullName.split(" ")[0]}. We&apos;re getting your order ready.
              <br />
              We sent a confirmation email to {order.email}.
            </p>
            <p className="tag">Order #{order.number}</p>
          </header>
        ) : (
          <header className="receipt-hero stack tight">
            <h1 className="page-t">Order {order.number}</h1>
            <p className="muted">Placed on {shortDate(order.createdAt)}</p>
          </header>
        )}
        {order.status === "Cancelled" ? (
          <Notice tone="warn">
            <p>
              <b>This order was cancelled.</b> Nothing is owed on it.
            </p>
          </Notice>
        ) : (
          <Steps status={order.status} />
        )}
        <Payment order={order} files={files} />

        <section className="panel stack">
          <div className="spread">
            <h2>Your order</h2>
            <span className="small muted">
              {items} {items === 1 ? "item" : "items"}
            </span>
          </div>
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
          <Bill
            subtotal={order.subtotal}
            discountTotal={order.discountTotal}
            discountCode={order.discountCode}
            shippingTotal={order.shippingTotal}
            total={order.total}
            tax={order.tax}
          />
          <div className="receipt-pay stack tight">
            <h3>Payment</h3>
            {paid ? (
              <p className="dot">
                <b>Paid.</b> {inr(order.amountPaid)} received by {paymentName(order.paymentMethod)}.
              </p>
            ) : (
              <p className="muted">{paymentName(order.paymentMethod)}</p>
            )}
          </div>
        </section>

        {order.status === "Delivered" && (
          <section className="stack tight" aria-labelledby="rate">
            <h2 id="rate">Rate your items</h2>
            {toRate.map((l) =>
              reviewed.has(l.variantId) ? (
                <p key={l.variantId} className="panel dot">
                  <b>{l.productName}</b>: You reviewed this. Thank you.
                </p>
              ) : (
                <ReviewForm key={l.variantId} number={order.number} token={guest?.token} variantId={l.variantId} productName={l.productName} />
              ),
            )}
          </section>
        )}

        {order.invoice && (
          <section className="panel stack tight">
            <h2>{order.invoice.kind === "Receipt" ? "Receipt" : "Tax invoice"}</h2>
            <p className="muted">
              Invoice {order.invoice.number}, dated {shortDate(order.invoice.date)}
            </p>
            <p>
              <a className="btn ghost sm" href={files("invoice.pdf")}>
                <FileText className="ico" aria-hidden="true" />
                Download invoice (PDF)
              </a>
            </p>
          </section>
        )}

        <section className="panel stack">
          <h2>Delivery</h2>
          <dl className="kv">
            <dt>Delivering to</dt>
            <dd>
              {a.fullName}
              <br />
              {a.line1}
              {a.line2 && `, ${a.line2}`}
              <br />
              {a.city}, {states.find((s) => s.code === a.stateCode)?.name ?? a.stateCode} {a.pincode}
            </dd>
            <dt>Phone</dt>
            <dd>{a.phone}</dd>
            <dt>Email</dt>
            <dd>{order.email}</dd>
            {order.buyerGstin && (
              <>
                <dt>GSTIN</dt>
                <dd className="mono">{order.buyerGstin}</dd>
              </>
            )}
          </dl>
        </section>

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

        <div className="receipt-actions">
          {!guest && (
            <Link className="btn ghost" href="/account">
              View in account
            </Link>
          )}
          <Link className="btn" href="/products">
            Continue shopping
          </Link>
        </div>
        {guest && (
          <aside>
            <p className="small muted">
              Bookmark <a className="inline" href={`${basePath}?token=${encodeURIComponent(guest.token)}`}>this page</a>. Without an account, this link is the only way back
              to your order.
            </p>
          </aside>
        )}
        <nav className="receipt-help" aria-label="Help">
          {AFTER_ORDER_HELP.map((h) => (
            <Link key={h.slug} href={`/help/${h.slug}`}>
              {h.title}
            </Link>
          ))}
        </nav>
      </div>
    </PageEnter>
  );
}
