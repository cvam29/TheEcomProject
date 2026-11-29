using Ecom.Api.Common;
using Ecom.Api.Data;

namespace Ecom.Api.Features.Invoices;

public record InvoiceParty(string Name, string? Address, string? Gstin, InvoiceState? State);
public record InvoiceState(string Code, string Name);
/// <summary><c>Value</c> = LineTotal − LineDiscount ("Value after discount") = Taxable + Cgst + Sgst + Igst.</summary>
public record InvoiceLine(string Description, string? Hsn, int Qty, decimal UnitPrice, decimal Discount, decimal Taxable, decimal Rate,
    decimal Cgst, decimal Sgst, decimal Igst, decimal Value);
public record InvoiceTotals(decimal Taxable, decimal Cgst, decimal Sgst, decimal Igst, decimal Total);
public record InvoicePayment(string Method, decimal Paid, decimal BalanceDue);
public record OriginalInvoice(string Number, DateOnly Date);

/// <summary>
/// The one source for the admin's HTML preview and the PDF (spec §7.7 "The PDF", "In the admin"). Number and Date are null on a preview
/// (before Shipped). IntraState picks the CGST/SGST columns, otherwise IGST. There is no rounding row: the lines (shipping included) sum
/// exactly to Totals.Total.
/// </summary>
public record InvoiceDocument(InvoiceKind Kind, string? Number, DateOnly? Date, bool IntraState, InvoiceParty Supplier, InvoiceParty Recipient,
    InvoiceState PlaceOfSupply, List<InvoiceLine> Lines, InvoiceTotals Totals, string AmountInWords, InvoicePayment Payment,
    OriginalInvoice? OriginalInvoice = null)
{
    public const string ShippingSac = "9965";

    /// <summary>
    /// Built only from the order's snapshot (lines, tax split, shipping tax fields) plus the store's identity, so a re-render always
    /// prints the same figures. <paramref name="issued"/> null = preview.
    /// </summary>
    public static InvoiceDocument ForOrder(Order o, Invoice? issued, StoreOptions s)
    {
        var goods = o.Lines.OrderBy(l => l.Id).ToList(); // cart order
        var lines = goods.Select(l => new InvoiceLine(
            string.IsNullOrWhiteSpace(l.VariantName) ? l.ProductName : $"{l.ProductName} ({l.VariantName})", l.HsnCode, l.Quantity, l.UnitPrice,
            l.LineDiscount, l.TaxableValue, l.GstRate, l.Cgst, l.Sgst, l.Igst, l.LineTotal - l.LineDiscount)).ToList();
        if (o.ShippingTotal != 0)
            lines.Add(new InvoiceLine("Shipping", ShippingSac, 1, o.ShippingTotal, 0m, o.ShippingTaxable, goods.Max(l => l.GstRate),
                o.ShippingCgst, o.ShippingSgst, o.ShippingIgst, o.ShippingTotal)); // shipping is taxed at the highest line rate (§7.7)
        var a = o.ShippingAddress;
        return new InvoiceDocument(
            issued?.Kind ?? (s.Gstin is null ? InvoiceKind.Receipt : InvoiceKind.TaxInvoice), issued?.Number, issued?.InvoiceDate,
            o.PlaceOfSupply == s.StateCode,
            new InvoiceParty(s.LegalName ?? s.Name, s.Address, s.Gstin, State(s.StateCode)),
            new InvoiceParty(a.FullName, string.Join(", ", new[] { a.Line1, a.Line2, a.City, a.Pincode }.Where(x => !string.IsNullOrWhiteSpace(x))),
                o.BuyerGstin, State(a.StateCode)),
            State(o.PlaceOfSupply)!,
            lines,
            new InvoiceTotals(o.TaxableTotal, o.CgstTotal, o.SgstTotal, o.IgstTotal, o.Total),
            global::Ecom.Api.Features.Invoices.AmountInWords.Rupees(o.Total),
            new InvoicePayment(o.PaymentMethod, o.AmountPaid, o.BalanceDue));
    }

    private static InvoiceState? State(string? code) =>
        code is null ? null : new InvoiceState(code, IndianStates.All.FirstOrDefault(x => x.Code == code).Name ?? code);
}
