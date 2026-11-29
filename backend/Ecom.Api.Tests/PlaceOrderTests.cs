using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Ecom.Api.Data;
using Microsoft.EntityFrameworkCore;
using Npgsql;
using static Ecom.Api.Tests.CatalogHelpers;
using static Ecom.Api.Tests.OrderHelpers;

namespace Ecom.Api.Tests;

[Collection("api")]
public class PlaceOrderTests(ApiFactory f)
{
    private Task<HttpResponseMessage> Post(HttpClient c, object body) => c.PostAsJsonAsync("/store/orders", body);

    private async Task AssertInvalid(object body, string field, HttpClient? c = null)
    {
        var res = await Post(c ?? f.Anonymous(), body);
        Assert.Equal(HttpStatusCode.BadRequest, res.StatusCode);
        Assert.True((await res.Json()).GetProperty("errors").TryGetProperty(field, out _), $"no error for {field}");
    }

    [Fact]
    public async Task PlaceOrder_Guest_201_UserIdNull_StockDecremented()
    {
        var v = await OneVariant(f, price: 250m, stock: 5);
        var res = await Post(f.Anonymous(), Body([Line(v, 2)]));
        Assert.Equal(HttpStatusCode.Created, res.StatusCode);
        var body = await res.Json();
        var number = body.GetProperty("number").GetString()!;
        Assert.Matches("^[0-9]{4,}$", number);
        Assert.Equal($"/store/orders/{number}", res.Headers.Location!.OriginalString);
        Assert.Matches("^[A-Za-z0-9_-]{43}$", body.GetProperty("accessToken").GetString()!); // 32 bytes, base64url
        Assert.Equal(500m, body.GetProperty("total").GetDecimal());

        var o = await OrderRow(f, number);
        Assert.Null(o.UserId);
        Assert.Equal(OrderStatus.Pending, o.Status);
        Assert.Equal(PaymentStatus.Unpaid, o.PaymentStatus);
        Assert.Equal(0m, o.AmountPaid);
        Assert.Equal(0m, o.AmountRefunded);
        Assert.Equal(0m, o.ReturnedTotal);
        Assert.Equal("COD", o.PaymentMethod);
        Assert.Equal(3, await Stock(f, v));
    }

    [Fact]
    public async Task PlaceOrder_GuestWithExistingCustomerEmail_NotLinked()
    {
        var v = await OneVariant(f);
        var number = (await Place(f.Anonymous(), Body([Line(v)], email: "customer@demo.local"))).GetProperty("number").GetString()!;
        var o = await OrderRow(f, number);
        Assert.Null(o.UserId);
        Assert.Equal("customer@demo.local", o.Email);
    }

    [Fact]
    public async Task PlaceOrder_Authenticated_LinksUser()
    {
        var v = await OneVariant(f);
        var c = await f.ClientAs("customer@demo.local");
        var number = (await Place(c, Body([Line(v)], email: GuestEmail()))).GetProperty("number").GetString()!;
        Assert.Equal(await f.UserIdAsync("customer@demo.local"), (await OrderRow(f, number)).UserId);
    }

    [Fact]
    public async Task PlaceOrder_Staff_403()
    {
        var v = await OneVariant(f);
        Assert.Equal(HttpStatusCode.Forbidden, (await Post(await f.ClientAs("staff@demo.local"), Body([Line(v)]))).StatusCode);
    }

    [Fact]
    public async Task PlaceOrder_WithAddressId_SnapshotsAddress()
    {
        var v = await OneVariant(f);
        var (c, email) = await NewCustomer(f);
        var a = await (await c.PostAsJsonAsync("/store/me/addresses", new { label = "Work", fullName = "Ravi K", phone = "9000000001",
            line1 = "4th Floor, Tower B", city = "Pune", stateCode = "27", pincode = "411001" })).Json();
        var number = (await Place(c, new { lines = new[] { Line(v) }, email, addressId = a.GetProperty("id").GetGuid(), paymentMethod = "UPI" }))
            .GetProperty("number").GetString()!;
        var o = await OrderRow(f, number);
        Assert.Equal(new ShippingAddress("Ravi K", "9000000001", "4th Floor, Tower B", null, "Pune", "27", "411001"), o.ShippingAddress);
        Assert.Equal("27", o.PlaceOfSupply);
        Assert.Equal("UPI", o.PaymentMethod);
    }

    [Fact]
    public async Task PlaceOrder_OtherUsersAddressId_404()
    {
        var v = await OneVariant(f);
        var (a, _) = await NewCustomer(f);
        var (b, bEmail) = await NewCustomer(f);
        var addr = await (await a.PostAsJsonAsync("/store/me/addresses", new { fullName = "A", phone = "9000000002", line1 = "x", city = "y", stateCode = "29", pincode = "560002" })).Json();
        var body = new { lines = new[] { Line(v) }, email = bEmail, addressId = addr.GetProperty("id").GetGuid(), paymentMethod = "COD" };
        Assert.Equal(HttpStatusCode.NotFound, (await Post(b, body)).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await Post(f.Anonymous(), body)).StatusCode); // addressId needs a customer
        Assert.Equal(10, await Stock(f, v));
    }

    [Fact]
    public async Task PlaceOrder_BothAddressAndAddressId_400()
    {
        var v = await OneVariant(f);
        var c = await f.ClientAs("customer@demo.local");
        await AssertInvalid(new { lines = new[] { Line(v) }, email = GuestEmail(), address = Addr(), addressId = Guid.NewGuid(), paymentMethod = "COD" }, "address", c);
        await AssertInvalid(new { lines = new[] { Line(v) }, email = GuestEmail(), paymentMethod = "COD" }, "address", c);
    }

    [Fact]
    public async Task PlaceOrder_UnknownPaymentMethod_400()
    {
        var v = await OneVariant(f);
        await AssertInvalid(Body([Line(v)], paymentMethod: "Bitcoin"), "paymentMethod");
        await AssertInvalid(Body([Line(v)], paymentMethod: ""), "paymentMethod");
    }

    [Fact]
    public async Task PlaceOrder_InvalidStateCode_400()
    {
        var v = await OneVariant(f);
        await AssertInvalid(Body([Line(v)], state: "99"), "address.stateCode");
        await AssertInvalid(Body([Line(v)], state: "KA"), "address.stateCode");
    }

    [Fact]
    public async Task PlaceOrder_InvalidBuyerGstin_400()
    {
        var v = await OneVariant(f);
        await AssertInvalid(Body([Line(v)], buyerGstin: "12345"), "buyerGstin");
        await AssertInvalid(Body([Line(v)], buyerGstin: "29ABCDE1234F1X5"), "buyerGstin"); // 14th character must be Z
        var number = (await Place(f.Anonymous(), Body([Line(v)], buyerGstin: " 27aapfu0939f1zv "))).GetProperty("number").GetString()!;
        Assert.Equal("27AAPFU0939F1ZV", (await OrderRow(f, number)).BuyerGstin);
    }

    [Fact]
    public async Task PlaceOrder_InvalidBody_400()
    {
        var v = await OneVariant(f);
        await AssertInvalid(Body([]), "lines");
        await AssertInvalid(Body([Line(v, 0)]), "lines");
        await AssertInvalid(Body([Line(v)], email: "not-an-email"), "email");
        await AssertInvalid(new { lines = new[] { Line(v) }, email = GuestEmail(), address = new { fullName = "", phone = "1", line1 = "", city = "", stateCode = "29", pincode = "12" }, paymentMethod = "COD" },
            "address.pincode");
        Assert.Equal(10, await Stock(f, v));
    }

    [Fact]
    public async Task PlaceOrder_IntraState_CgstSgst_Snapshotted()
    {
        var ids = await Product(f, [2499m, 899m], name: "Whey " + Guid.NewGuid().ToString("N")[..6]);
        var code = await NewDiscount(f, value: 200m);
        var number = (await Place(f.Anonymous(), Body([Line(ids[0]), Line(ids[1])], discountCode: code))).GetProperty("number").GetString()!;
        var o = await OrderRow(f, number);
        var l = o.Lines.OrderByDescending(x => x.UnitPrice).ToList();
        Assert.Equal("29", o.PlaceOfSupply);
        Assert.Equal(code, o.DiscountCode);
        Assert.Equal(3398m, o.Subtotal);
        Assert.Equal(200m, o.DiscountTotal);
        Assert.Equal([147.09m, 52.91m], l.Select(x => x.LineDiscount));
        Assert.Equal([1993.13m, 717.03m], l.Select(x => x.TaxableValue));
        Assert.Equal([179.39m, 64.53m], l.Select(x => x.Cgst));
        Assert.Equal([179.39m, 64.53m], l.Select(x => x.Sgst));
        Assert.All(l, x => Assert.Equal(0m, x.Igst));
        Assert.All(l, x => { Assert.Equal("2106", x.HsnCode); Assert.Equal(18m, x.GstRate); Assert.StartsWith("Whey ", x.ProductName); Assert.Equal("Default", x.VariantName); });
        Assert.Equal(2710.16m, o.TaxableTotal);
        Assert.Equal(243.92m, o.CgstTotal);
        Assert.Equal(243.92m, o.SgstTotal);
        Assert.Equal(0m, o.IgstTotal);
        Assert.Equal(3198.00m, o.Total);

        // later catalog edits never touch the snapshot
        await Db(f, async db =>
        {
            await db.ProductVariants.Where(x => ids.Contains(x.Id)).ExecuteUpdateAsync(s => s.SetProperty(x => x.Price, 1m).SetProperty(x => x.Name, "Changed"));
            return await db.Products.Where(p => p.Variants.Any(x => ids.Contains(x.Id))).ExecuteUpdateAsync(s => s.SetProperty(p => p.Name, "Renamed").SetProperty(p => p.GstRate, 5m));
        });
        var again = await OrderRow(f, number);
        Assert.All(again.Lines, x => { Assert.StartsWith("Whey ", x.ProductName); Assert.Equal("Default", x.VariantName); Assert.Equal(18m, x.GstRate); });
        Assert.Equal([2499m, 899m], again.Lines.Select(x => x.UnitPrice).OrderDescending());
    }

    [Fact]
    public async Task PlaceOrder_InterState_Igst_Snapshotted()
    {
        var v = await OneVariant(f, price: 1180m);
        var number = (await Place(f.Anonymous(), Body([Line(v)], state: "27"))).GetProperty("number").GetString()!;
        var o = await OrderRow(f, number);
        Assert.Equal("27", o.PlaceOfSupply);
        var l = Assert.Single(o.Lines);
        Assert.Equal((1000m, 0m, 0m, 180m), (l.TaxableValue, l.Cgst, l.Sgst, l.Igst));
        Assert.Equal((1000m, 0m, 0m, 180m), (o.TaxableTotal, o.CgstTotal, o.SgstTotal, o.IgstTotal));
    }

    [Fact]
    public async Task PlaceOrder_DiscountSpreadAcrossLines_TotalsReconcile()
    {
        await using var shop = f.Variant(new Dictionary<string, string?> { ["Store:FlatShipping"] = "49", ["Store:FreeShippingOver"] = "0" });
        var a = await OneVariant(f, price: 333.33m, gst: 5m);
        var b = await OneVariant(f, price: 1234.56m, gst: 18m);
        var c = await OneVariant(f, price: 77.77m, gst: 40m, stock: 50);
        var code = await NewDiscount(f, type: "Percent", value: 17m);
        foreach (var state in new[] { "29", "07" })
        {
            var number = (await Place(shop.Anonymous(), Body([Line(a, 3), Line(b, 1), Line(c, 7)], state: state, discountCode: code))).GetProperty("number").GetString()!;
            var o = await OrderRow(f, number);
            Assert.Equal(3, o.Lines.Count);
            Assert.Equal(o.Subtotal, o.Lines.Sum(l => l.LineTotal));
            Assert.Equal(Math.Round(o.Subtotal * 0.17m, 2, MidpointRounding.AwayFromZero), o.DiscountTotal);
            Assert.Equal(o.DiscountTotal, o.Lines.Sum(l => l.LineDiscount));
            Assert.All(o.Lines, l =>
            {
                Assert.Equal(l.UnitPrice * l.Quantity, l.LineTotal);
                Assert.InRange(l.LineDiscount, 0m, l.LineTotal);
                Assert.Equal(l.LineTotal - l.LineDiscount, l.TaxableValue + l.Cgst + l.Sgst + l.Igst);
                Assert.Equal(l.Cgst, l.Sgst);
            });
            Assert.Equal(49m, o.ShippingTotal);
            Assert.Equal(o.Subtotal - o.DiscountTotal + o.ShippingTotal, o.Total);
            Assert.Equal(o.Total, o.TaxableTotal + o.CgstTotal + o.SgstTotal + o.IgstTotal);
            Assert.Equal(o.TaxableTotal, o.Lines.Sum(l => l.TaxableValue) + o.ShippingTaxable);
            Assert.Equal(o.CgstTotal, o.Lines.Sum(l => l.Cgst) + o.ShippingCgst);
            Assert.Equal(o.IgstTotal, o.Lines.Sum(l => l.Igst) + o.ShippingIgst);
            Assert.Equal(state == "29", o.CgstTotal > 0);
            Assert.Equal(state != "29", o.IgstTotal > 0);
        }
        Assert.Equal(2, await UsedCount(f, code));
    }

    [Fact]
    public async Task PlaceOrder_LowercaseDiscountCode_Applied()
    {
        var v = await OneVariant(f, price: 1000m);
        var code = await NewDiscount(f, value: 100m);
        var number = (await Place(f.Anonymous(), Body([Line(v)], discountCode: code.ToLowerInvariant()))).GetProperty("number").GetString()!;
        var o = await OrderRow(f, number);
        Assert.Equal(code, o.DiscountCode);
        Assert.Equal(900m, o.Total);
        Assert.Equal(1, await UsedCount(f, code));
    }

    [Fact]
    public async Task PlaceOrder_InvalidDiscount_409_discount_invalid()
    {
        var v = await OneVariant(f);
        await AssertConflict(await Post(f.Anonymous(), Body([Line(v)], discountCode: "NOSUCHCODE2")), "discount_invalid");
        Assert.Equal(10, await Stock(f, v));
    }

    [Fact]
    public async Task PlaceOrder_NoGstinStore_ZeroTax()
    {
        await using var noGst = f.Variant(new Dictionary<string, string?> { ["Store:Gstin"] = "", ["Store:FlatShipping"] = "40", ["Store:FreeShippingOver"] = "0" });
        var v = await OneVariant(f, price: 1180m);
        var number = (await Place(noGst.Anonymous(), Body([Line(v, 2)]))).GetProperty("number").GetString()!;
        var o = await OrderRow(f, number);
        Assert.Equal((0m, 0m, 0m), (o.CgstTotal, o.SgstTotal, o.IgstTotal));
        Assert.Equal((0m, 0m, 0m, 40m), (o.ShippingCgst, o.ShippingSgst, o.ShippingIgst, o.ShippingTaxable));
        Assert.Equal(2400m, o.Total);
        Assert.Equal(o.Total, o.TaxableTotal);
        var l = Assert.Single(o.Lines);
        Assert.Equal((2360m, 0m, 0m, 0m), (l.TaxableValue, l.Cgst, l.Sgst, l.Igst));
    }

    [Fact]
    public async Task PlaceOrder_OutOfStock_409_NoPartialWrites()
    {
        // requote catches plain shortages before any write
        var plenty = await OneVariant(f, stock: 5);
        var scarce = await OneVariant(f, stock: 1);
        var code = await NewDiscount(f, value: 10m);
        var email = GuestEmail();
        await AssertConflict(await Post(f.Anonymous(), Body([Line(plenty), Line(scarce, 2)], email: email, discountCode: code)), "out_of_stock");

        // a sale landing between requote and the stock UPDATE: the first line's stock is taken, the second UPDATE finds 0 rows,
        // and the whole transaction rolls back. The test holds the second row's lock until the API is waiting on it.
        Assert.True(plenty.CompareTo(scarce) < 0, "stock is taken in variant-id order, so the first line's UPDATE runs before the blocked one");
        var cs = await Db(f, db => Task.FromResult(db.Database.GetConnectionString()!));
        await using var conn = new NpgsqlConnection(cs);
        await conn.OpenAsync();
        await using var tx = await conn.BeginTransactionAsync();
        await using (var cmd = new NpgsqlCommand("""UPDATE "ProductVariants" SET "Stock" = 0 WHERE "Id" = @id""", conn, tx))
        {
            cmd.Parameters.AddWithValue("id", scarce);
            await cmd.ExecuteNonQueryAsync();
        }
        var placing = Post(f.Anonymous(), Body([Line(plenty), Line(scarce)], email: email, discountCode: code));
        await WaitForLockWait(cs);
        await tx.CommitAsync();
        await AssertConflict(await placing, "out_of_stock");

        Assert.Equal(5, await Stock(f, plenty));
        Assert.Equal(0, await Stock(f, scarce));
        Assert.Equal(0, await UsedCount(f, code));
        Assert.Equal(0, await Db(f, db => db.Orders.CountAsync(o => o.Email == email)));
    }

    /// <summary>
    /// Waits until some backend is blocked on a row lock (the API's stock UPDATE). Polls from its own connection, outside any transaction:
    /// pg_stat_activity is a snapshot held for the whole transaction that first reads it.
    /// </summary>
    private static async Task WaitForLockWait(string connectionString)
    {
        await using var conn = new NpgsqlConnection(connectionString);
        await conn.OpenAsync();
        for (var i = 0; i < 400; i++)
        {
            await using var cmd = new NpgsqlCommand("""SELECT count(*) FROM pg_stat_activity WHERE wait_event_type = 'Lock' AND query LIKE 'UPDATE "ProductVariants"%'""", conn);
            if ((long)(await cmd.ExecuteScalarAsync())! > 0) return;
            await Task.Delay(25);
        }
        throw new TimeoutException("The API never waited on the locked row");
    }

    [Fact]
    public async Task PlaceOrder_LastUnit_Concurrent_OneWins()
    {
        var v = await OneVariant(f, stock: 1);
        var emails = new[] { GuestEmail(), GuestEmail() };
        var results = await Task.WhenAll(emails.Select(e => Post(f.Anonymous(), Body([Line(v)], email: e))));
        Assert.Single(results, r => r.StatusCode == HttpStatusCode.Created);
        var loser = Assert.Single(results, r => r.StatusCode != HttpStatusCode.Created);
        Assert.Equal(HttpStatusCode.Conflict, loser.StatusCode);
        Assert.Contains((await loser.Json()).GetProperty("code").GetString(), new[] { "out_of_stock", "concurrency" });
        Assert.Equal(0, await Stock(f, v));
        Assert.Equal(1, await Db(f, db => db.Orders.CountAsync(o => emails.Contains(o.Email))));
    }

    [Fact]
    public async Task PlaceOrder_WellStocked_10Concurrent_AllSucceed()
    {
        var v = await OneVariant(f, stock: 50);
        var results = await Task.WhenAll(Enumerable.Range(0, 10).Select(_ => Post(f.Anonymous(), Body([Line(v)]))));
        Assert.All(results, r => Assert.Equal(HttpStatusCode.Created, r.StatusCode));
        Assert.Equal(40, await Stock(f, v));
        var numbers = await Task.WhenAll(results.Select(async r => (await r.Json()).GetProperty("number").GetString()));
        Assert.Equal(10, numbers.Distinct().Count());
    }

    [Fact]
    public async Task PlaceOrder_DiscountAtMaxUses_Concurrent()
    {
        var v = await OneVariant(f, stock: 100);
        var code = await NewDiscount(f, value: 5m, maxUses: 3);
        var results = await Task.WhenAll(Enumerable.Range(0, 8).Select(_ => Post(f.Anonymous(), Body([Line(v)], discountCode: code))));
        Assert.Equal(3, results.Count(r => r.StatusCode == HttpStatusCode.Created));
        foreach (var r in results.Where(r => r.StatusCode != HttpStatusCode.Created)) await AssertConflict(r, "discount_invalid");
        Assert.Equal(3, await UsedCount(f, code));
        Assert.Equal(97, await Stock(f, v)); // losers' stock was rolled back
    }

    [Fact]
    public async Task PlaceOrder_AddsPlacedEvent()
    {
        var v = await OneVariant(f);
        var guest = (await Place(f.Anonymous(), Body([Line(v)]))).GetProperty("number").GetString()!;
        var mine = (await Place(await f.ClientAs("customer@demo.local"), Body([Line(v)]))).GetProperty("number").GetString()!;
        var customerId = await f.UserIdAsync("customer@demo.local");
        foreach (var (number, by) in new[] { (guest, (Guid?)null), (mine, customerId) })
        {
            var o = await OrderRow(f, number);
            var e = Assert.Single(await Db(f, db => db.OrderEvents.AsNoTracking().Where(x => x.OrderId == o.Id).ToListAsync()));
            Assert.Equal((OrderEventKind.Status, "Order placed", by), (e.Kind, e.Text, e.ByUserId));
        }
    }

    [Fact]
    public async Task PlaceOrder_ShippingTaxStored()
    {
        await using var shop = f.Variant(new Dictionary<string, string?> { ["Store:FlatShipping"] = "99", ["Store:FreeShippingOver"] = "5000" });
        var v = await OneVariant(f, price: 1180m);
        var number = (await Place(shop.Anonymous(), Body([Line(v)]))).GetProperty("number").GetString()!;
        var o = await OrderRow(f, number);
        Assert.Equal(99m, o.ShippingTotal);
        // 99 / 1.18 = 83.90 taxable, tax 15.10, halves 7.55
        Assert.Equal((83.90m, 7.55m, 7.55m, 0m), (o.ShippingTaxable, o.ShippingCgst, o.ShippingSgst, o.ShippingIgst));
        Assert.Equal((1083.90m, 97.55m, 97.55m), (o.TaxableTotal, o.CgstTotal, o.SgstTotal));
        Assert.Equal(1279m, o.Total);
    }

    [Fact]
    public async Task PlaceOrder_SubtotalAboveMoneyLimit_400()
    {
        // Each line and the discounted total fit numeric(12,2), but the subtotal doesn't (M7 review item).
        var ids = await Product(f, [6_000_000_000m, 6_000_000_000m], stock: 5);
        var code = await NewDiscount(f, value: 5_000_000_000m);
        var body = Body([Line(ids[0]), Line(ids[1])], discountCode: code);
        var quote = await f.Anonymous().PostAsJsonAsync("/store/checkout/quote", body);
        Assert.Equal(HttpStatusCode.BadRequest, quote.StatusCode);
        Assert.True((await quote.Json()).GetProperty("errors").TryGetProperty("lines", out _));
        await AssertInvalid(body, "lines");
        Assert.Equal(5, await Stock(f, ids[0]));
        Assert.Equal(0, await UsedCount(f, code));
    }
}
