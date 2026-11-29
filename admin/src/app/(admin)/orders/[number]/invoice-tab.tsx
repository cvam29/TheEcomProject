import type { components } from "@/lib/schema";
import { istDate, money } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Facts } from "@/components/ui/facts";
import { StatusDot } from "@/components/ui/status-dot";

export type InvoiceDoc = components["schemas"]["InvoiceDocument"];
type Line = InvoiceDoc["lines"][number];

const head = "border-b border-line bg-tint px-3.5 py-2.5 text-xs font-medium whitespace-nowrap text-ink-muted first:pl-4 last:pr-4";
const cell = "h-12 px-3.5 first:pl-4 last:pr-4";
const n = (v: number | string) => Number(v);
const m = (v: number | string) => money(v, "INR", true);
const small = "block text-xs text-ink-muted";

/** "CGST 9%" when every taxed line has one rate (`share` of it), else just "CGST". */
function rateOf(d: InvoiceDoc, share: number) {
  const rates = new Set(d.lines.map((l) => n(l.rate)).filter((r) => r > 0));
  return rates.size === 1 ? ` ${+([...rates][0] * share).toFixed(2)}%` : "";
}

/** The invoice as the PDF prints it (one InvoiceDocument feeds both). Server-rendered, nothing hidden without JavaScript. */
export function InvoiceView({ d, orderNumber, placedOn, discount }: { d: InvoiceDoc; orderNumber: string; placedOn: string; discount: { code: string | null; amount: number } | null }) {
  const preview = !d.number;
  const cols: { h: string; v: (l: Line) => number | string }[] = d.intraState
    ? [
        { h: `CGST${rateOf(d, 0.5)}`, v: (l) => l.cgst },
        { h: `SGST${rateOf(d, 0.5)}`, v: (l) => l.sgst },
      ]
    : [{ h: `IGST${rateOf(d, 1)}`, v: (l) => l.igst }];
  const t = d.totals;
  const sums: [string, string, boolean?][] = [
    ["Taxable value", m(t.taxable)],
    ...(d.intraState ? ([["CGST", m(t.cgst)], ["SGST", m(t.sgst)]] as [string, string][]) : ([["IGST", m(t.igst)]] as [string, string][])),
    ["Total", m(t.total), true],
  ];
  return (
    <Card flush>
      <div className="grid gap-6 p-5 sm:p-8">
        <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
          <h2 className="flex items-center gap-2.5 text-xl font-semibold">
            Tax invoice {preview && <Badge>Preview</Badge>}
          </h2>
          <p className="text-left sm:text-right">
            <b className="font-semibold">{d.supplier.name}</b>
            <span className="block text-ink-muted">{d.supplier.address}</span>
            {d.supplier.gstin && <span className="block text-ink-muted">GSTIN {d.supplier.gstin}</span>}
          </p>
        </div>
        <div className="grid gap-5 border-y border-line py-4 md:grid-cols-3">
          <div className="grid content-start gap-2.5">
            <p>
              <span className={small}>Invoice number</span>
              {preview ? "Given when the order ships" : d.number}
            </p>
            {d.date && (
              <p>
                <span className={small}>Invoice date</span>
                {istDate(d.date)}
              </p>
            )}
            <p>
              <span className={small}>Order</span>#{orderNumber}, placed {placedOn}
            </p>
          </div>
          <p>
            <span className={small}>Billed and shipped to</span>
            {d.recipient.name}
            <span className="block">{d.recipient.address}</span>
          </p>
          <div className="grid content-start gap-2.5">
            <p>
              <span className={small}>Place of supply</span>
              {d.placeOfSupply.name} ({d.placeOfSupply.code})
            </p>
            <p>
              <span className={small}>Buyer GSTIN</span>
              {d.recipient.gstin ?? "None given"}
            </p>
          </div>
        </div>
        <div className="overflow-x-auto rounded-[10px] border border-line">
          <table className="w-full text-left">
            <thead>
              <tr>
                <th scope="col" className={head}>Item</th>
                <th scope="col" className={head}>HSN</th>
                <th scope="col" className={`${head} text-right`}>Qty</th>
                <th scope="col" className={`${head} text-right`}>Taxable value</th>
                {cols.map((c) => (
                  <th key={c.h} scope="col" className={`${head} text-right`}>{c.h}</th>
                ))}
                <th scope="col" className={`${head} text-right`}>Value after discount</th>
              </tr>
            </thead>
            <tbody>
              {d.lines.map((l, i) => (
                <tr key={i} className="border-b border-line last:border-b-0">
                  <td className={cell}>{l.description}</td>
                  <td className={`${cell} tabular-nums`}>{l.hsn}</td>
                  <td className={`${cell} text-right tabular-nums`}>{l.qty}</td>
                  <td className={`${cell} text-right whitespace-nowrap tabular-nums`}>{m(l.taxable)}</td>
                  {cols.map((c) => (
                    <td key={c.h} className={`${cell} text-right whitespace-nowrap tabular-nums`}>{m(c.v(l))}</td>
                  ))}
                  <td className={`${cell} text-right whitespace-nowrap tabular-nums`}>{m(l.value)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <dl className="grid justify-end gap-y-2 tabular-nums">
          {sums.map(([label, value, strong]) => (
            <div key={label} className={`grid grid-cols-[minmax(0,1fr)_120px] gap-x-6 text-right ${strong ? "font-semibold" : ""}`}>
              <dt className={strong ? "" : "text-ink-muted"}>{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
        <p className="border-t border-line pt-4 text-[13px] text-ink-muted">
          {d.amountInWords}.{discount && ` The ${discount.code ?? "order"} discount of ${money(discount.amount)} is already taken off the item values.`}
        </p>
      </div>
    </Card>
  );
}

/** Side cards: the number, date and PDF once issued; "Not issued yet" and a disabled button until then. Plus the GST facts. */
export function InvoiceSide({ d, downloadHref }: { d: InvoiceDoc; downloadHref: string }) {
  const rates = [...new Set(d.lines.map((l) => n(l.rate)).filter((r) => r > 0))];
  const tax = n(d.totals.cgst) + n(d.totals.sgst) + n(d.totals.igst);
  return (
    <>
      <Card title="Tax invoice">
        {d.number ? (
          <>
            <StatusDot>Issued</StatusDot>
            <Facts rows={[["Number", d.number], ["Date", d.date && istDate(d.date)]]} />
            <a href={downloadHref} className={buttonVariants()}>Download PDF</a>
          </>
        ) : (
          <>
            <StatusDot tone="idle">Not issued yet</StatusDot>
            <p className="text-[13px] text-ink-muted">The invoice gets its number and date when the order is marked as shipped. Until then this is a preview.</p>
            <Button disabled>Download PDF</Button>
          </>
        )}
      </Card>
      <Card title="GST">
        <Facts
          rows={[
            ["Supply", d.intraState ? `Within ${d.placeOfSupply.name}, so CGST and SGST` : `To ${d.placeOfSupply.name}, so IGST`],
            ["Rate", rates.length === 1 ? `${rates[0]}% on all items` : rates.length > 1 ? "Mixed rates" : null],
            ["Tax", m(tax)],
          ]}
        />
      </Card>
    </>
  );
}
