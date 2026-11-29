import type { ReactNode } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { api } from "@/lib/api";
import { can, requirePermission } from "@/lib/auth";
import { flashMessage } from "@/lib/flash";
import { getSettings } from "@/lib/store";
import { istDate, istDateTime, money } from "@/lib/utils";
import type { components } from "@/lib/schema";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Facts, Sums } from "@/components/ui/facts";
import { FormPage } from "@/components/ui/form-page";
import { FlashNotice } from "@/components/ui/notice";
import { StatusDot } from "@/components/ui/status-dot";
import { currentTab, Tabs } from "@/components/ui/tabs";
import { methodLabel, PAYMENT, STATUS_TONE } from "../labels";
import { addNote, cancelOrder, changeAddress, changeStatus, recordPayment, recordRefund } from "./actions";
import { InvoiceSide, InvoiceView, type InvoiceDoc } from "./invoice-tab";
import { AddressForm, CancelForm, CopyButton, NoteForm, PaymentForm, RefundForm, SavedAddressForm, StatusForm } from "./order-forms";

type Order = Required<components["schemas"]["AdminOrderDetail"]>;

const TABS = [
  { id: "general", label: "General" },
  { id: "shipping", label: "Shipping" },
  { id: "payments", label: "Payments" },
];
const INVOICE_TAB = { id: "invoice", label: "Invoice" };

const head = "border-b border-line bg-tint px-5 py-2.5 text-xs font-medium whitespace-nowrap text-ink-muted";
const cell = "h-[52px] px-5 whitespace-nowrap";
const n = (v: number | string) => Number(v);
const minus = (v: number) => `−${money(v)}`;

// No <Suspense>: the page is in the first HTML and shows without JavaScript.
export default async function OrderPage({ params, searchParams }: PageProps<"/orders/[number]">) {
  const me = await requirePermission(["orders.view", "orders.manage"]);
  const manage = can(me, "orders.manage");
  const [{ number }, sp] = await Promise.all([params, searchParams]);
  const [{ data }, { data: invoice }] = await Promise.all([
    api().GET("/admin/orders/{number}", { params: { path: { number } } }),
    api().GET("/admin/orders/{number}/invoice", { params: { path: { number } } }),
  ]);
  if (!data) notFound();
  const o = data as Order;
  // Only a store with a GSTIN issues tax invoices; the others get a receipt, linked from the General tab once shipped.
  const taxInvoice = invoice?.kind === "TaxInvoice" ? invoice : null;
  const tabs = taxInvoice ? [...TABS, INVOICE_TAB] : TABS;
  const tab = currentTab(tabs, sp.tab);

  const customerHref = o.customer && can(me, ["customers.view", "customers.manage"]) ? `/customers/${o.customer.id}` : null;
  const name = o.customer ? o.customer.fullName || o.customer.email : o.shippingAddress.fullName;
  const who = customerHref ? <Link href={customerHref} className="text-panel hover:underline">{name}</Link> : name;
  const flash = sp.saved === "address-saved" ? o.events.find((e) => e.kind === "Address")?.text : flashMessage(sp.saved);

  return (
    <FormPage
      back={{ href: "/orders", label: "Orders" }}
      title={`Order #${o.number}`}
      description={
        <>
          Placed {istDateTime(o.createdAt).replace(", ", " at ")} by {who} {!o.customer && <Badge>Guest</Badge>}
        </>
      }
      tabs={<Tabs path={`/orders/${o.number}`} tabs={tabs} current={sp.tab} />}
      side={
        tab === "general" ? (
          <GeneralSide o={o} manage={manage} cancelling={sp.cancel === "1"} who={who} />
        ) : tab === "shipping" ? (
          <ShippingSide o={o} manage={manage} customerHref={customerHref} />
        ) : tab === "invoice" && taxInvoice ? (
          <InvoiceSide d={taxInvoice} downloadHref={`/orders/${encodeURIComponent(o.number)}/invoice.pdf`} />
        ) : (
          paymentsSide(o, manage)
        )
      }
    >
      <FlashNotice message={flash} />
      {tab === "general" ? (
        <General o={o} manage={manage} />
      ) : tab === "shipping" ? (
        <Shipping o={o} manage={manage} />
      ) : tab === "invoice" && taxInvoice ? (
        <InvoiceView
          d={taxInvoice as InvoiceDoc}
          orderNumber={o.number}
          placedOn={istDate(o.createdAt)}
          discount={n(o.discountTotal) > 0 ? { code: o.discountCode ?? null, amount: n(o.discountTotal) } : null}
        />
      ) : (
        <Payments o={o} />
      )}
    </FormPage>
  );
}

function General({ o, manage }: { o: Order; manage: boolean }) {
  const t = o.tax;
  const gst =
    n(t.igstTotal) > 0
      ? `IGST ${money(t.igstTotal)}`
      : n(t.cgstTotal) + n(t.sgstTotal) > 0
        ? `CGST ${money(t.cgstTotal)} and SGST ${money(t.sgstTotal)}`
        : null;
  return (
    <>
      <Card title="Items" flush>
        <div className="relative overflow-x-auto">
          <table className="w-full text-left">
            <thead>
              <tr>
                <th scope="col" className={head}>Item</th>
                <th scope="col" className={`${head} text-right`}>Price</th>
                <th scope="col" className={`${head} text-right`}>Quantity</th>
                <th scope="col" className={`${head} text-right`}>Total</th>
              </tr>
            </thead>
            <tbody>
              {o.lines.map((l) => (
                <tr key={l.variantId} className="border-b border-line last:border-b-0">
                  <td className="px-5 py-2.5">
                    <span className="block font-medium">{l.productName}</span>
                    <span className="block text-[13px] text-ink-muted">{[l.variantName, l.sku].filter(Boolean).join(", ")}</span>
                  </td>
                  <td className={`${cell} text-right tabular-nums`}>{money(l.unitPrice)}</td>
                  <td className={`${cell} text-right tabular-nums`}>{l.quantity}</td>
                  <td className={`${cell} text-right tabular-nums`}>{money(l.lineTotal)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <Sums
          rows={[
            ["Subtotal", money(o.subtotal)],
            ...(n(o.discountTotal) > 0 ? [[`Discount ${o.discountCode ?? ""}`.trim(), minus(n(o.discountTotal))] as [string, string]] : []),
            ["Shipping", n(o.shippingTotal) > 0 ? money(o.shippingTotal) : "Free"],
            ...(gst ? [[`Includes ${gst}`, ""] as [string, string]] : []),
            ["Total", money(o.total), true],
            ...(n(o.returnedTotal) > 0 ? ([["Returned", minus(n(o.returnedTotal))], ["Net total", money(o.netTotal), true]] as [string, string, boolean?][]) : []),
          ]}
        />
      </Card>
      <Card title="Timeline">
        {manage && <NoteForm key={o.events.length} action={addNote.bind(null, o.number)} />}
        <ol className="grid">
          {o.events.map((e) => (
            <li key={e.id} className="border-b border-line py-3 first:pt-0 last:border-b-0 last:pb-0">
              <p className="break-words whitespace-pre-line">{e.text}</p>
              <p className="text-[13px] text-ink-muted">
                {istDateTime(e.at)}
                {e.byEmail && ` by ${e.byEmail}`}
              </p>
            </li>
          ))}
        </ol>
      </Card>
    </>
  );
}

function GeneralSide({ o, manage, cancelling, who }: { o: Order; manage: boolean; cancelling: boolean; who: ReactNode }) {
  const canCancel = manage && o.nextStatuses.includes("Cancelled");
  const held = n(o.held);
  const next = o.nextStatuses.filter((s) => s !== "Cancelled");
  return (
    <>
      {canCancel && cancelling ? (
        <CancelForm action={cancelOrder.bind(null, o.number)} number={o.number} held={held} />
      ) : (
        <Card title="Status">
          <div className="flex flex-wrap gap-x-4 gap-y-1">
            <StatusDot tone={STATUS_TONE[o.status]}>{o.status}</StatusDot>
            <StatusDot tone={PAYMENT[o.paymentStatus].tone}>{PAYMENT[o.paymentStatus].label}</StatusDot>
          </div>
          {manage && <StatusForm key={o.status} action={changeStatus.bind(null, o.number)} next={next} />}
          {canCancel && (
            <Link href={`/orders/${o.number}?cancel=1`} className={buttonVariants({ variant: "danger" })}>
              Cancel order
            </Link>
          )}
          <p className="text-[13px] text-ink-muted">
            {canCancel
              ? held > 0
                ? `It holds ${money(held)}. Cancelling refunds that and puts the items back in stock`
                : "Cancelling puts the items back in stock"
              : o.nextStatuses.length === 0
                ? `A ${o.status.toLowerCase()} order can't change status`
                : null}
          </p>
        </Card>
      )}
      {o.invoice?.kind === "Receipt" && (
        <Card title="Receipt">
          <p>Receipt {o.invoice.number}, issued {istDate(o.invoice.date)}.</p>
          <a href={`/orders/${encodeURIComponent(o.number)}/invoice.pdf`} className={buttonVariants()}>Download receipt PDF</a>
        </Card>
      )}
      <Card title="Customer">
        <Facts
          rows={[
            ["Name", <>{who} {!o.customer && <Badge>Guest</Badge>}</>],
            ["Email", o.email],
            ["Phone", o.customer?.phone || o.shippingAddress.phone],
          ]}
        />
      </Card>
    </>
  );
}

async function Shipping({ o, manage }: { o: Order; manage: boolean }) {
  const { data: states = [] } = await api().GET("/store/states");
  const editable = manage && (o.status === "Pending" || o.status === "Confirmed");
  return <AddressForm key={o.events.length} action={changeAddress.bind(null, o.number)} address={o.shippingAddress} states={states} editable={editable} />;
}

async function ShippingSide({ o, manage, customerHref }: { o: Order; manage: boolean; customerHref: string | null }) {
  const settings = await getSettings();
  const editable = manage && (o.status === "Pending" || o.status === "Confirmed");
  const a = o.shippingAddress;
  const inUse = o.savedAddresses.find((s) => s.fullName === a.fullName && s.line1 === a.line1 && (s.line2 ?? null) === (a.line2 ?? null) && s.city === a.city && s.pincode === a.pincode && s.stateCode === a.stateCode)?.id;
  const freeOver = n(settings?.freeShippingOver ?? 0);
  return (
    <>
      {o.savedAddresses.length > 0 && (
        <SavedAddressForm
          key={o.events.length}
          action={changeAddress.bind(null, o.number)}
          addresses={o.savedAddresses}
          inUse={inUse}
          editable={editable}
          customerLink={customerHref && <Link href={`${customerHref}?tab=addresses`} className="text-[13px] text-panel hover:underline">{o.customer?.fullName || "View customer"}</Link>}
        />
      )}
      <Card title="Shipping charge">
        <p className="text-2xl font-semibold tabular-nums">{n(o.shippingTotal) > 0 ? money(o.shippingTotal) : "Free"}</p>
        {freeOver > 0 && <p className="text-[13px] text-ink-muted">Orders of {money(freeOver)} or more ship free</p>}
      </Card>
    </>
  );
}

function Payments({ o }: { o: Order }) {
  const due = n(o.balanceDue);
  const upiId = o.upiLink ? new URL(o.upiLink).searchParams.get("pa") : null;
  return (
    <>
      <Card title="Payments" flush>
        {o.payments.length === 0 ? (
          <p className="px-5 py-6 text-center text-ink-muted">No payments recorded yet.</p>
        ) : (
          <div className="relative overflow-x-auto">
            <table className="w-full text-left">
              <thead>
                <tr>
                  <th scope="col" className={head}>Date</th>
                  <th scope="col" className={head}>Payment method</th>
                  <th scope="col" className={head}>Result</th>
                  <th scope="col" className={head}>Reference</th>
                  <th scope="col" className={`${head} text-right`}>Total</th>
                </tr>
              </thead>
              <tbody>
                {o.payments.map((p) => {
                  const refund = p.kind === "Refund";
                  return (
                    <tr key={p.id} className="border-b border-line last:border-b-0">
                      <td className={cell}>{istDateTime(p.createdAt)}</td>
                      <td className={`${cell} font-medium`}>{refund ? `Refund by ${methodLabel(p.method)}` : methodLabel(p.method)}</td>
                      <td className={cell}>
                        {refund ? <StatusDot tone="idle">Refunded</StatusDot> : p.result === "Failed" ? <StatusDot tone="danger">Failed</StatusDot> : <StatusDot>Successful</StatusDot>}
                      </td>
                      <td className={`${cell} text-ink-muted`}>{p.reference ?? p.note ?? ""}</td>
                      <td className={`${cell} text-right tabular-nums`}>{refund ? minus(n(p.amount)) : money(p.amount)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        <Sums
          rows={[
            ["Order total", money(o.total)],
            ...(n(o.returnedTotal) > 0 ? [["Returned", minus(n(o.returnedTotal))] as [string, string]] : []),
            ["Paid, successful payments only", money(o.amountPaid)],
            ...(n(o.amountRefunded) > 0 ? [["Refunded", minus(n(o.amountRefunded))] as [string, string]] : []),
            ["Balance due", money(due), true],
          ]}
        />
      </Card>
      {o.upiLink && (
        <Card title={`Collect ${money(due)} by UPI`}>
          <div className="flex flex-wrap items-start gap-5">
            {/* eslint-disable-next-line @next/next/no-img-element -- an SVG from the admin's own route, not an optimisable image */}
            <img src={`/orders/${o.number}/upi-qr`} alt="UPI QR code" width={148} height={148} className="shrink-0 rounded-lg border border-line bg-surface p-2" />
            <div className="grid min-w-0 flex-1 basis-64 gap-2">
              <p>The shopper sees this code on their order page. Scanning it opens their UPI app with the amount and order number filled in.</p>
              {upiId && <p className="text-ink-muted">Paying to {upiId}</p>}
              <code className="block rounded-lg border border-line bg-canvas px-3 py-2 font-mono text-xs break-all">{o.upiLink}</code>
              <div>
                <CopyButton text={o.upiLink} />
              </div>
              <p className="text-[13px] text-ink-muted">UPI payments aren&apos;t confirmed automatically. Check your bank app, then record the payment.</p>
            </div>
          </div>
        </Card>
      )}
    </>
  );
}

/** Record payment while something is due, Refund while the order holds money; no side column otherwise (a wide table). */
function paymentsSide(o: Order, manage: boolean) {
  const due = n(o.balanceDue);
  const held = n(o.held);
  if (!manage || ((o.status === "Cancelled" || due <= 0) && held <= 0)) return null;
  return (
    <>
      {o.status !== "Cancelled" && due > 0 && <PaymentForm key={o.payments.length} action={recordPayment.bind(null, o.number)} method={o.paymentMethod} due={due} />}
      {held > 0 && <RefundForm key={o.payments.length} action={recordRefund.bind(null, o.number)} held={held} />}
    </>
  );
}
