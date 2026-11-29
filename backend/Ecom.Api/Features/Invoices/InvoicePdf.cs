using System.Globalization;
using Ecom.Api.Data;
using QuestPDF.Drawing;
using QuestPDF.Fluent;
using QuestPDF.Helpers;
using QuestPDF.Infrastructure;

namespace Ecom.Api.Features.Invoices;

/// <summary>
/// Spec §7.7 "The PDF" (QuestPDF, Community licence). The chiseled image has no system fonts, ICU or tzdata, so the font (Noto Sans,
/// OFL, has ₹ U+20B9) is embedded and registered here, money is formatted by <see cref="IndianMoney"/> and dates in the invariant culture.
/// </summary>
public static class InvoicePdf
{
    private const string Font = "Noto Sans";

    static InvoicePdf()
    {
        QuestPDF.Settings.License = LicenseType.Community;
        QuestPDF.Settings.UseSystemFonts = false; // same output on a dev box and in the container
        var asm = typeof(InvoicePdf).Assembly;
        foreach (var name in new[] { "Fonts.NotoSans-Regular.ttf", "Fonts.NotoSans-Bold.ttf" })
        {
            using var s = asm.GetManifestResourceStream(name) ?? throw new InvalidOperationException($"Embedded font {name} is missing");
            FontManager.RegisterFontFromStream(s);
        }
    }

    public static string Title(InvoiceKind k) => k switch
    {
        InvoiceKind.Receipt => "Receipt",
        InvoiceKind.CreditNote => "Credit note",
        _ => "Tax invoice",
    };

    public static byte[] Render(InvoiceDocument d)
    {
        var gst = d.Kind != InvoiceKind.Receipt;
        return Document.Create(doc => doc.Page(page =>
        {
            page.Size(PageSizes.A4);
            page.Margin(24);
            page.DefaultTextStyle(t => t.FontFamily(Font).FontSize(8));

            page.Header().PaddingBottom(10).Row(row =>
            {
                row.RelativeItem().Text(Title(d.Kind)).FontSize(18).Bold();
                row.RelativeItem().AlignRight().Column(c =>
                {
                    c.Item().Text($"No. {d.Number ?? "Preview"}").Bold();
                    c.Item().Text($"Date: {d.Date?.ToString("dd MMM yyyy", CultureInfo.InvariantCulture) ?? "-"}");
                    if (d.OriginalInvoice is { } orig)
                        c.Item().Text($"Against invoice {orig.Number} of {orig.Date.ToString("dd MMM yyyy", CultureInfo.InvariantCulture)}");
                });
            });

            page.Content().Column(col =>
            {
                col.Spacing(8);
                col.Item().Row(row =>
                {
                    row.RelativeItem().Element(e => Party(e, "From", d.Supplier, gst));
                    row.ConstantItem(16);
                    row.RelativeItem().Element(e => Party(e, "Bill to / Ship to", d.Recipient, gst));
                });
                col.Item().Text($"Place of supply: {State(d.PlaceOfSupply)}");
                col.Item().Element(e => Lines(e, d, gst));
                col.Item().AlignRight().Width(220).Element(e => Totals(e, d, gst));
                col.Item().Text(t => { t.Span("Amount in words: ").Bold(); t.Span(d.AmountInWords); });
                // Payment is live, not part of the issued document, so it says which day it describes.
                col.Item().Text($"Payment status on {IndiaTime.Today(DateTimeOffset.UtcNow).ToString("dd MMM yyyy", CultureInfo.InvariantCulture)}: {d.Payment.Method}. " +
                    $"Paid {IndianMoney.Format(d.Payment.Paid)}, balance due {IndianMoney.Format(d.Payment.BalanceDue)}.");
            });

            page.Footer().AlignCenter().Text(t =>
            {
                t.Span("Computer-generated document, no signature required. Page ");
                t.CurrentPageNumber();
                t.Span(" of ");
                t.TotalPages();
            });
        })).GeneratePdf();
    }

    private static string State(InvoiceState? s) => s is null ? "-" : $"{s.Name} ({s.Code})";

    private static string Rate(decimal r) => r.ToString("0.##", CultureInfo.InvariantCulture) + "%";

    private static void Party(IContainer e, string label, InvoiceParty p, bool gst) => e.Column(c =>
    {
        c.Item().Text(label).FontColor(Colors.Grey.Darken1);
        c.Item().Text(p.Name).Bold();
        if (!string.IsNullOrWhiteSpace(p.Address)) c.Item().Text(p.Address);
        if (gst && p.Gstin is not null) c.Item().Text($"GSTIN: {p.Gstin}");
        if (p.State is not null) c.Item().Text($"State: {State(p.State)}");
    });

    private static void Lines(IContainer e, InvoiceDocument d, bool gst) => e.Table(t =>
    {
        // Goods/services lines exactly as stored; shipping (SAC 9965) is one more line. No rounding row: they sum to the total.
        var heads = new List<string> { "#", "Description" };
        if (gst) heads.Add("HSN/SAC");
        heads.AddRange(["Qty", "Unit price", "Discount"]);
        if (gst) heads.AddRange(d.IntraState ? ["Taxable value", "Rate", "CGST", "SGST"] : ["Taxable value", "Rate", "IGST"]);
        heads.Add("Value after discount");

        t.ColumnsDefinition(c =>
        {
            foreach (var h in heads)
                switch (h)
                {
                    case "#": c.ConstantColumn(14); break;
                    case "Description": c.RelativeColumn(3); break;
                    case "HSN/SAC": c.ConstantColumn(44); break;
                    case "Qty": c.ConstantColumn(24); break;
                    case "Rate": c.ConstantColumn(28); break;
                    default: c.RelativeColumn(1.3f); break;
                }
        });
        t.Header(h =>
        {
            foreach (var x in heads)
                h.Cell().Background(Colors.Grey.Lighten3).Padding(3).Element(c => x is "#" or "Description" or "HSN/SAC" ? c : c.AlignRight()).Text(x).Bold();
        });
        var i = 0;
        foreach (var l in d.Lines)
        {
            var cells = new List<(string Text, bool Right)> { ((++i).ToString(CultureInfo.InvariantCulture), false), (l.Description, false) };
            if (gst) cells.Add((l.Hsn ?? "-", false));
            cells.AddRange([(l.Qty.ToString(CultureInfo.InvariantCulture), true), (IndianMoney.Format(l.UnitPrice), true), (IndianMoney.Format(l.Discount), true)]);
            if (gst)
            {
                cells.AddRange([(IndianMoney.Format(l.Taxable), true), (Rate(l.Rate), true)]);
                if (d.IntraState) cells.AddRange([(IndianMoney.Format(l.Cgst), true), (IndianMoney.Format(l.Sgst), true)]);
                else cells.Add((IndianMoney.Format(l.Igst), true));
            }
            cells.Add((IndianMoney.Format(l.Value), true));
            foreach (var (text, right) in cells)
                t.Cell().BorderBottom(0.5f).BorderColor(Colors.Grey.Lighten2).Padding(3).Element(c => right ? c.AlignRight() : c).Text(text);
        }
    });

    private static void Totals(IContainer e, InvoiceDocument d, bool gst) => e.Table(t =>
    {
        t.ColumnsDefinition(c => { c.RelativeColumn(); c.RelativeColumn(); });
        void Row(string label, decimal v, bool bold = false)
        {
            t.Cell().Padding(2).Text(label).Bold();
            var cell = t.Cell().Padding(2).AlignRight().Text(IndianMoney.Format(v));
            if (bold) cell.Bold();
        }
        if (gst)
        {
            Row("Taxable value", d.Totals.Taxable);
            if (d.IntraState) { Row("CGST", d.Totals.Cgst); Row("SGST", d.Totals.Sgst); }
            else Row("IGST", d.Totals.Igst);
        }
        Row("Total", d.Totals.Total, bold: true);
    });
}
