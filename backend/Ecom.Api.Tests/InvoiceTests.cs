using System.Net;
using System.Text.Json;
using System.Text.RegularExpressions;
using Ecom.Api.Features.Invoices;
using Microsoft.EntityFrameworkCore;
using UglyToad.PdfPig;
using static Ecom.Api.Tests.CatalogHelpers;
using static Ecom.Api.Tests.OrderHelpers;

namespace Ecom.Api.Tests;

/// <summary>Spec §7.7: invoice issued on Shipped (one per order), preview before, PDF for admin, guest and customer.</summary>
[Collection("api")]
public class InvoiceTests(ApiFactory f)
{
    private const string BuyerIntra = "29AAACB1234C1Z5";
    private const string BuyerInter = "27AAACB1234C1Z5";

    private async Task<(string Number, string Token)> NewOrder(string state = "29", decimal price = 1180m, string? buyerGstin = null,
        HttpClient? client = null, string? email = null, ApiFactory? via = null)
    {
        var v = await OneVariant(f, price: price);
        var o = await Place(client ?? (via ?? f).Anonymous(), Body([Line(v)], email: email, state: state, buyerGstin: buyerGstin));
        return (o.GetProperty("number").GetString()!, o.GetProperty("accessToken").GetString()!);
    }

    private Task<int> Invoices(string number) =>
        Db(f, db => db.Invoices.CountAsync(i => db.Orders.Any(o => o.Id == i.OrderId && o.Number == number)));

    private static async Task<JsonElement> Doc(HttpClient c, string number)
    {
        var res = await c.GetAsync($"/admin/orders/{number}/invoice");
        await Mgmt.Is(res, HttpStatusCode.OK);
        return await res.Json();
    }

    private static async Task<byte[]> Pdf(HttpResponseMessage res, string number)
    {
        await Mgmt.Is(res, HttpStatusCode.OK);
        Assert.Equal("application/pdf", res.Content.Headers.ContentType?.MediaType);
        Assert.Equal($"attachment; filename=\"{number}.pdf\"", res.Content.Headers.GetValues("Content-Disposition").Single());
        var bytes = await res.Content.ReadAsByteArrayAsync();
        Assert.Equal("%PDF", System.Text.Encoding.ASCII.GetString(bytes, 0, 4));
        return bytes;
    }

    /// <summary>All the PDF's words, whitespace removed (PdfPig's word splitting differs from ours).</summary>
    private static string PdfText(byte[] pdf)
    {
        using var doc = PdfDocument.Open(pdf);
        return Squash(string.Concat(doc.GetPages().SelectMany(p => p.GetWords()).Select(w => w.Text)));
    }

    private static string Squash(string s) => Regex.Replace(s, @"\s+", "");

    private static string InvoiceNumber(JsonElement doc) => doc.Str("number")!;

    [Fact]
    public async Task Preview_BeforeShip_HasNoNumber()
    {
        var (n, _) = await NewOrder(buyerGstin: BuyerIntra);
        var c = await Mgmt.Owner(f);
        var d = await Doc(c, n);
        Assert.Null(d.Str("number"));
        Assert.Null(d.Str("date"));
        Assert.Equal("TaxInvoice", d.Str("kind"));
        Assert.True(d.GetProperty("intraState").GetBoolean());
        Assert.Equal("2106", d.GetProperty("lines")[0].Str("hsn"));
        Assert.Equal(BuyerIntra, d.GetProperty("recipient").Str("gstin"));
        Assert.Equal("29ABCDE1234F1Z5", d.GetProperty("supplier").Str("gstin"));
        Assert.Equal("Demo Store Private Limited", d.GetProperty("supplier").Str("name"));
        Assert.Equal("Karnataka", d.GetProperty("placeOfSupply").Str("name"));
        Assert.Equal("Rupees one thousand one hundred and eighty only", d.Str("amountInWords"));
        await Mgmt.Is(await c.GetAsync($"/admin/orders/{n}/invoice.pdf"), HttpStatusCode.NotFound);
        Assert.Equal(0, await Invoices(n));
        await Mgmt.Is(await c.GetAsync("/admin/orders/999999999/invoice"), HttpStatusCode.NotFound);
    }

    [Fact]
    public async Task Ship_IssuesInvoice_Once()
    {
        var (n, _) = await NewOrder();
        var c = await Mgmt.Owner(f);
        await Mgmt.Ship(c, n);
        var d = await Doc(c, n);
        Assert.Matches(@"^INV\d{2}-\d{2}-\d{6}$", InvoiceNumber(d));
        Assert.Equal(IndiaTime.Today(DateTimeOffset.UtcNow).ToString("yyyy-MM-dd"), d.Str("date"));
        Assert.Equal("TaxInvoice", d.Str("kind"));
        Assert.Equal(1, await Invoices(n));

        await Mgmt.Is(await Mgmt.SetStatus(c, n, "Delivered"), HttpStatusCode.OK);
        Assert.Equal(1, await Invoices(n));
        Assert.Equal(InvoiceNumber(d), InvoiceNumber(await Doc(c, n))); // same document, same number
        var detail = await Mgmt.Detail(c, n);
        Assert.Contains(detail.GetProperty("events").EnumerateArray(), e => e.Str("kind") == "Invoice" && e.Str("text")!.Contains(InvoiceNumber(d)));
        Assert.Equal(InvoiceNumber(d), detail.GetProperty("invoice").Str("number"));

        var row = await Db(f, db => db.Invoices.AsNoTracking().SingleAsync(i => i.Number == InvoiceNumber(d)));
        var order = await OrderRow(f, n);
        Assert.Equal((order.Total, order.TaxableTotal, order.CgstTotal, order.SgstTotal, order.IgstTotal),
            (row.Total, row.TaxableTotal, row.CgstTotal, row.SgstTotal, row.IgstTotal));
    }

    [Fact]
    public async Task Ship_Twice_Concurrently_OneInvoice()
    {
        var c = await Mgmt.Owner(f);
        for (var round = 0; round < 3; round++)
        {
            var (n, _) = await NewOrder();
            await Mgmt.Is(await Mgmt.SetStatus(c, n, "Confirmed"), HttpStatusCode.OK);
            var results = await Task.WhenAll(Mgmt.SetStatus(c, n, "Shipped"), Mgmt.SetStatus(c, n, "Shipped"));
            Assert.Single(results, r => r.StatusCode == HttpStatusCode.OK);
            Assert.Single(results, r => r.StatusCode == HttpStatusCode.Conflict);
            Assert.Equal(1, await Invoices(n));
        }
    }

    [Fact]
    public async Task StoreOrderDetail_IncludesInvoiceAfterShip()
    {
        var (cust, email) = await NewCustomer(f);
        var (n, token) = await NewOrder(client: cust, email: email);
        var guest = await (await f.Anonymous().GetAsync($"/store/orders/{n}?token={token}")).Json();
        Assert.Equal(JsonValueKind.Null, guest.GetProperty("invoice").ValueKind);
        await Mgmt.Ship(await Mgmt.Owner(f), n);

        foreach (var res in new[] { await f.Anonymous().GetAsync($"/store/orders/{n}?token={token}"), await cust.GetAsync($"/store/me/orders/{n}") })
        {
            await Mgmt.Is(res, HttpStatusCode.OK);
            var inv = (await res.Json()).GetProperty("invoice");
            Assert.Matches(@"^INV\d{2}-\d{2}-\d{6}$", inv.Str("number"));
            Assert.Equal(IndiaTime.Today(DateTimeOffset.UtcNow).ToString("yyyy-MM-dd"), inv.Str("date"));
            Assert.Equal("TaxInvoice", inv.Str("kind"));
        }
    }

    [Fact]
    public async Task InvoiceDocument_LinesSumToTotal_NoRoundingRow()
    {
        await using var v = f.Variant(new Dictionary<string, string?> { ["Store:FlatShipping"] = "49.99", ["Store:FreeShippingOver"] = "0" });
        var variants = await Product(f, [333.33m, 199.99m, 87.45m]);
        var code = await NewDiscount(f, value: 99.99m);
        var placed = await Place(v.Anonymous(), new
        {
            lines = new[] { Line(variants[0]), Line(variants[1], 2), Line(variants[2], 3) }, email = GuestEmail(), address = Addr("29"),
            paymentMethod = "COD", discountCode = code, buyerGstin = (string?)null,
        });
        var n = placed.GetProperty("number").GetString()!;
        var d = await Doc(await v.ClientAs("owner@demo.local"), n);
        var lines = d.GetProperty("lines").EnumerateArray().ToList();
        var totals = d.GetProperty("totals");

        Assert.Equal(4, lines.Count); // three goods lines and shipping, nothing else
        Assert.DoesNotContain(lines, l => l.Str("description")!.Contains("Round", StringComparison.OrdinalIgnoreCase));
        var ship = lines[^1];
        Assert.Equal(InvoiceDocument.ShippingSac, ship.Str("hsn"));
        Assert.Equal(49.99m, ship.Dec("value"));
        Assert.Equal(18m, ship.Dec("rate"));
        foreach (var l in lines)
        {
            Assert.Equal(l.Dec("value"), l.Dec("taxable") + l.Dec("cgst") + l.Dec("sgst") + l.Dec("igst"));
            Assert.Equal(l.Dec("cgst"), l.Dec("sgst"));
            Assert.Equal(0m, l.Dec("igst"));
        }
        Assert.Equal(99.99m, lines.Sum(l => l.Dec("discount")));
        Assert.Equal(placed.Dec("total"), totals.Dec("total"));
        Assert.Equal(totals.Dec("total"), lines.Sum(l => l.Dec("value")));
        Assert.Equal(totals.Dec("taxable"), lines.Sum(l => l.Dec("taxable")));
        Assert.Equal(totals.Dec("cgst"), lines.Sum(l => l.Dec("cgst")));
        Assert.Equal(totals.Dec("sgst"), lines.Sum(l => l.Dec("sgst")));
        Assert.Equal(totals.Dec("total"), totals.Dec("taxable") + totals.Dec("cgst") + totals.Dec("sgst") + totals.Dec("igst"));
        Assert.Equal(placed.Dec("total"), d.GetProperty("payment").Dec("balanceDue"));
    }

    [Fact]
    public async Task AdminInvoicePdf_ReturnsPdf_WithFilename()
    {
        var (n, _) = await NewOrder();
        var c = await Mgmt.Owner(f);
        await Mgmt.Ship(c, n);
        var number = InvoiceNumber(await Doc(c, n));
        await Pdf(await c.GetAsync($"/admin/orders/{n}/invoice.pdf"), number);
        await Pdf(await (await UserWith(f, "orders.view")).GetAsync($"/admin/orders/{n}/invoice.pdf"), number);
        var noOrders = await UserWith(f, "products.view");
        await Mgmt.Is(await noOrders.GetAsync($"/admin/orders/{n}/invoice.pdf"), HttpStatusCode.Forbidden);
        await Mgmt.Is(await noOrders.GetAsync($"/admin/orders/{n}/invoice"), HttpStatusCode.Forbidden);
        await Mgmt.Is(await c.GetAsync("/admin/orders/999999999/invoice.pdf"), HttpStatusCode.NotFound);
    }

    [Fact]
    public async Task InvoicePdf_IntraState_ContainsCgstSgst()
    {
        var (n, _) = await NewOrder(state: "29", buyerGstin: BuyerIntra);
        var c = await Mgmt.Owner(f);
        await Mgmt.Ship(c, n);
        var number = InvoiceNumber(await Doc(c, n));
        var bytes = await Pdf(await c.GetAsync($"/admin/orders/{n}/invoice.pdf"), number);
        // The review's sample: ECOM_SAMPLE_INVOICE_PDF=<path> dotnet test --filter InvoicePdf_IntraState
        if (Environment.GetEnvironmentVariable("ECOM_SAMPLE_INVOICE_PDF") is { Length: > 0 } sample) await File.WriteAllBytesAsync(sample, bytes);

        var text = PdfText(bytes);
        foreach (var s in new[]
                 {
                     "Tax invoice", number, "Demo Store Private Limited", "29ABCDE1234F1Z5", BuyerIntra, "Karnataka (29)", "2106", "18%", "CGST", "SGST",
                     "₹90.00", "₹1,000.00", "₹1,180.00", "Rupees one thousand one hundred and eighty only",
                 })
            Assert.Contains(Squash(s), text);
        Assert.Contains("Valueafter", text); // the header "Value after discount" wraps, so its last word lands elsewhere in the text
        Assert.DoesNotContain("IGST", text);
        Assert.DoesNotContain("Rounding", text);
    }

    [Fact]
    public async Task InvoicePdf_InterState_ContainsIgst()
    {
        var (n, _) = await NewOrder(state: "27", price: 2360m, buyerGstin: BuyerInter);
        var c = await Mgmt.Owner(f);
        await Mgmt.Ship(c, n);
        var number = InvoiceNumber(await Doc(c, n));
        var text = PdfText(await Pdf(await c.GetAsync($"/admin/orders/{n}/invoice.pdf"), number));
        foreach (var s in new[]
                 {
                     "Tax invoice", number, "29ABCDE1234F1Z5", BuyerInter, "Maharashtra (27)", "2106", "18%", "IGST",
                     "₹360.00", "₹2,000.00", "₹2,360.00", "Rupees two thousand three hundred and sixty only",
                 })
            Assert.Contains(Squash(s), text);
        Assert.DoesNotContain("CGST", text);
        Assert.DoesNotContain("SGST", text);
    }

    [Fact]
    public async Task GuestInvoicePdf_WrongToken_404()
    {
        var (n, token) = await NewOrder();
        var a = f.Anonymous();
        await Mgmt.Is(await a.GetAsync($"/store/orders/{n}/invoice.pdf?token={token}"), HttpStatusCode.NotFound); // not issued yet
        await Mgmt.Ship(await Mgmt.Owner(f), n);
        await Mgmt.Is(await a.GetAsync($"/store/orders/{n}/invoice.pdf?token=wrong"), HttpStatusCode.NotFound);
        await Mgmt.Is(await a.GetAsync($"/store/orders/{n}/invoice.pdf?token={token[..^1]}"), HttpStatusCode.NotFound);
        await Mgmt.Is(await a.GetAsync($"/store/orders/{n}/invoice.pdf"), HttpStatusCode.NotFound);
        await Mgmt.Is(await a.GetAsync($"/store/orders/999999999/invoice.pdf?token={token}"), HttpStatusCode.NotFound);
        var number = InvoiceNumber(await Doc(await Mgmt.Owner(f), n));
        await Pdf(await a.GetAsync($"/store/orders/{n}/invoice.pdf?token={token}"), number);
    }

    [Fact]
    public async Task MeInvoicePdf_OtherCustomer_404()
    {
        var (owner, email) = await NewCustomer(f);
        var (other, _) = await NewCustomer(f);
        var (n, _) = await NewOrder(client: owner, email: email);
        await Mgmt.Ship(await Mgmt.Owner(f), n);
        await Mgmt.Is(await other.GetAsync($"/store/me/orders/{n}/invoice.pdf"), HttpStatusCode.NotFound);
        await Mgmt.Is(await f.Anonymous().GetAsync($"/store/me/orders/{n}/invoice.pdf"), HttpStatusCode.Unauthorized);
        var number = InvoiceNumber(await Doc(await Mgmt.Owner(f), n));
        await Pdf(await owner.GetAsync($"/store/me/orders/{n}/invoice.pdf"), number);
    }

    [Fact]
    public async Task NoGstinStore_IssuesReceipt()
    {
        await using var v = f.Variant(new Dictionary<string, string?> { ["Store:Gstin"] = "" });
        var (n, _) = await NewOrder(via: v);
        var c = await v.ClientAs("owner@demo.local");
        Assert.Equal("Receipt", (await Doc(c, n)).Str("kind"));
        await Mgmt.Ship(c, n);
        var d = await Doc(c, n);
        Assert.Equal("Receipt", d.Str("kind"));
        Assert.Matches(@"^INV\d{2}-\d{2}-\d{6}$", InvoiceNumber(d)); // receipts share the invoice series
        Assert.Equal(1, await Invoices(n));
        var text = PdfText(await Pdf(await c.GetAsync($"/admin/orders/{n}/invoice.pdf"), InvoiceNumber(d)));
        Assert.Contains("Receipt", text);
        Assert.Contains(Squash("₹1,180.00"), text);
        Assert.DoesNotContain("Taxinvoice", text);
        Assert.DoesNotContain("GST", text);
    }
}
