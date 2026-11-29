using System.Net;
using System.Net.Http.Json;
using Ecom.Api.Data;
using Ecom.Api.Features.Carts;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using static Ecom.Api.Tests.CartHelpers;
using static Ecom.Api.Tests.CatalogHelpers;
using static Ecom.Api.Tests.OrderHelpers;

namespace Ecom.Api.Tests;

[Collection("api")]
public class CartCheckoutTests(ApiFactory f)
{
    [Fact]
    public async Task Checkout_GuestCart_CreatesOrder_ConvertsCart()
    {
        var v = await OneVariant(f, price: 250m, stock: 5);
        var (id, token, url) = await NewCart(f);
        var g = Guest(f, token);

        var empty = await g.PostAsJsonAsync($"{url}/checkout", CheckoutBody());
        await Expect(empty, HttpStatusCode.BadRequest);
        Assert.True((await empty.Json()).GetProperty("errors").TryGetProperty("lines", out _));

        await Ok(SetLine(g, url, v, 2));
        var bad = await g.PostAsJsonAsync($"{url}/checkout", CheckoutBody(paymentMethod: "Bitcoin")); // same validation as place-order
        await Expect(bad, HttpStatusCode.BadRequest);
        Assert.True((await bad.Json()).GetProperty("errors").TryGetProperty("paymentMethod", out _));

        var res = await g.PostAsJsonAsync($"{url}/checkout", CheckoutBody());
        await Expect(res, HttpStatusCode.Created);
        var body = await res.Json();
        var number = body.GetProperty("number").GetString()!;
        Assert.Equal($"/store/orders/{number}", res.Headers.Location!.OriginalString);
        Assert.Matches("^[A-Za-z0-9_-]{43}$", body.GetProperty("accessToken").GetString()!);
        Assert.Equal(500m, body.GetProperty("total").GetDecimal());

        var cart = await CartRow(f, id);
        Assert.Equal((CartStatus.Converted, number), (cart.Status, cart.OrderNumber));
        var o = await OrderRow(f, number);
        Assert.Null(o.UserId);
        var line = Assert.Single(o.Lines);
        Assert.Equal((v, 2, 500m), (line.VariantId, line.Quantity, line.LineTotal));
        Assert.Equal(3, await Stock(f, v));
        Assert.Equal("Converted", (await Ok(g.GetAsync(url))).GetProperty("status").GetString());
    }

    [Fact]
    public async Task Checkout_Twice_409_cart_closed()
    {
        var v = await OneVariant(f);
        var (_, token, url) = await NewCart(f);
        var g = Guest(f, token);
        await Ok(SetLine(g, url, v, 1));
        await Expect(await g.PostAsJsonAsync($"{url}/checkout", CheckoutBody()), HttpStatusCode.Created);
        await AssertConflict(await g.PostAsJsonAsync($"{url}/checkout", CheckoutBody()), "cart_closed");
        Assert.Equal(9, await Stock(f, v));
    }

    [Fact]
    public async Task Checkout_Concurrent_SameCart_OneOrder()
    {
        var v = await OneVariant(f, stock: 50);
        var code = await NewDiscount(f, value: 5m);
        var (id, token, url) = await NewCart(f);
        var g = Guest(f, token);
        await Ok(SetLine(g, url, v, 2));
        await Ok(g.PutAsJsonAsync($"{url}/discount", new { code }));
        var email = GuestEmail();

        var results = await Task.WhenAll(Enumerable.Range(0, 6).Select(_ => Guest(f, token).PostAsJsonAsync($"{url}/checkout", CheckoutBody(email))));
        var won = Assert.Single(results, r => r.StatusCode == HttpStatusCode.Created);
        foreach (var r in results.Where(r => r != won)) await AssertConflict(r, "cart_closed");
        Assert.Equal(1, await Db(f, db => db.Orders.CountAsync(o => o.Email == email)));
        Assert.Equal(48, await Stock(f, v)); // the losers' stock and discount use were rolled back
        Assert.Equal(1, await UsedCount(f, code));
        Assert.Equal((await won.Json()).GetProperty("number").GetString(), (await CartRow(f, id)).OrderNumber);
    }

    [Fact]
    public async Task Checkout_OutOfStock_409_CartStaysActive()
    {
        var v = await OneVariant(f, stock: 5);
        var (id, token, url) = await NewCart(f);
        var g = Guest(f, token);
        await Ok(SetLine(g, url, v, 2));
        await Db(f, db => db.ProductVariants.Where(x => x.Id == v).ExecuteUpdateAsync(s => s.SetProperty(x => x.Stock, 1)));

        await AssertConflict(await g.PostAsJsonAsync($"{url}/checkout", CheckoutBody()), "out_of_stock");
        Assert.Equal(CartStatus.Active, (await CartRow(f, id)).Status);
        Assert.Equal(1, await Stock(f, v));
        var cart = await Ok(g.GetAsync(url));
        Assert.Equal("insufficient_stock", cart.GetProperty("lines")[0].GetProperty("error").GetString());

        await Ok(SetLine(g, url, v, 1)); // still editable, and now it goes through
        await Expect(await g.PostAsJsonAsync($"{url}/checkout", CheckoutBody()), HttpStatusCode.Created);
        Assert.Equal(0, await Stock(f, v));
    }

    /// <summary>
    /// Opens the gap between checkout loading the cart and claiming it: a test transaction locks ProductVariants, so checkout's repricing
    /// read waits; meanwhile a line edit commits (it touches only Carts and CartLines). The checkout must then refuse, not order the stale cart.
    /// </summary>
    [Fact]
    public async Task Checkout_CartEditedDuringCheckout_409_concurrency()
    {
        var v = await OneVariant(f, stock: 10);
        var (id, token, url) = await NewCart(f);
        await Ok(SetLine(Guest(f, token), url, v, 2));
        var email = GuestEmail();

        using var scope = f.Services.CreateScope();
        var lockDb = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var tx = await lockDb.Database.BeginTransactionAsync();
        await lockDb.Database.ExecuteSqlRawAsync("LOCK TABLE \"ProductVariants\" IN ACCESS EXCLUSIVE MODE");
        Task<HttpResponseMessage> checkout, edit;
        try
        {
            checkout = Guest(f, token).PostAsJsonAsync($"{url}/checkout", CheckoutBody(email));
            await Until(() => Db(f, db => db.Database.SqlQueryRaw<int>(
                "SELECT count(*)::int AS \"Value\" FROM pg_stat_activity WHERE wait_event_type = 'Lock' AND query LIKE '%ProductVariants%'").SingleAsync()),
                n => n >= 1, "checkout waiting on the lock");
            edit = SetLine(Guest(f, token), url, v, 3); // commits, then its response waits on the lock to reprice
            await Until(() => Db(f, db => db.CartLines.Where(l => l.CartId == id).Select(l => l.Qty).SingleAsync()), q => q == 3, "edit committed");
        }
        finally
        {
            await tx.RollbackAsync();
        }

        await AssertConflict(await checkout, "concurrency");
        await Expect(await edit, HttpStatusCode.OK);
        var cart = await CartRow(f, id);
        Assert.Equal((CartStatus.Active, (string?)null, 3), (cart.Status, cart.OrderNumber, cart.Lines.Single().Qty));
        Assert.Equal(0, await Db(f, db => db.Orders.CountAsync(o => o.Email == email)));
        Assert.Equal(10, await Stock(f, v));
        await Expect(await Guest(f, token).PostAsJsonAsync($"{url}/checkout", CheckoutBody(email)), HttpStatusCode.Created); // the fresh cart goes through
        Assert.Equal(7, await Stock(f, v));
    }

    private static async Task Until<T>(Func<Task<T>> read, Func<T, bool> done, string what)
    {
        for (var i = 0; i < 200; i++)
        {
            if (done(await read())) return;
            await Task.Delay(50);
        }
        Assert.Fail($"timed out waiting for: {what}");
    }

    [Fact]
    public async Task Checkout_MeCart_WithAddressId()
    {
        var v = await OneVariant(f, price: 300m);
        var (c, email) = await NewCustomer(f);
        var a = await (await c.PostAsJsonAsync("/store/me/addresses", new { label = "Home", fullName = "Ravi K", phone = "9000000001",
            line1 = "4th Floor, Tower B", city = "Pune", stateCode = "27", pincode = "411001" })).Json();
        var cartId = (await Ok(SetLine(c, Me, v, 2))).GetProperty("id").GetGuid();

        var res = await c.PostAsJsonAsync($"{Me}/checkout", new { email, addressId = a.GetProperty("id").GetGuid(), paymentMethod = "UPI" });
        await Expect(res, HttpStatusCode.Created);
        var number = (await res.Json()).GetProperty("number").GetString()!;
        var o = await OrderRow(f, number);
        Assert.Equal(await f.UserIdAsync(email), o.UserId);
        Assert.Equal(("27", "Pune", "UPI", 600m), (o.PlaceOfSupply, o.ShippingAddress.City, o.PaymentMethod, o.Total));
        Assert.Equal((CartStatus.Converted, number), ((await CartRow(f, cartId)).Status, (await CartRow(f, cartId)).OrderNumber));

        var next = await Ok(c.GetAsync(Me)); // a fresh cart after checkout
        Assert.NotEqual(cartId, next.GetProperty("id").GetGuid());
        Assert.Empty(next.GetProperty("lines").EnumerateArray());
        Assert.Contains(number, (await (await c.GetAsync("/store/me/orders")).Json()).GetProperty("items").EnumerateArray().Select(i => i.GetProperty("number").GetString()));
    }

    [Fact]
    public async Task ClosedCart_RejectsChanges_409_cart_closed()
    {
        var v = await OneVariant(f);
        var (id, token, url) = await NewCart(f);
        var g = Guest(f, token);
        await Ok(SetLine(g, url, v, 1));
        await Expect(await g.PostAsJsonAsync($"{url}/checkout", CheckoutBody()), HttpStatusCode.Created);

        await AssertConflict(await SetLine(g, url, v, 3), "cart_closed");
        await AssertConflict(await SetLine(g, url, v, 0), "cart_closed");
        await AssertConflict(await g.DeleteAsync($"{url}/lines"), "cart_closed");
        await AssertConflict(await g.PutAsJsonAsync($"{url}/discount", new { code = "ANY" }), "cart_closed");
        await AssertConflict(await g.DeleteAsync($"{url}/discount"), "cart_closed");
        await AssertConflict(await g.PutAsJsonAsync($"{url}/state", new { stateCode = "29" }), "cart_closed");
        await AssertConflict(await g.DeleteAsync($"{url}/state"), "cart_closed");
        var cart = await CartRow(f, id);
        Assert.Equal((1, (string?)null, (string?)null), (cart.Lines.Single().Qty, cart.DiscountCode, cart.StateCode));
    }

    [Fact]
    public async Task CartCheckout_MatchesPlaceOrder_Totals()
    {
        await using var shop = f.Variant(new Dictionary<string, string?> { ["Store:FlatShipping"] = "99", ["Store:FreeShippingOver"] = "100000" });
        var ids = await Product(f, [2499m, 899m], gst: 18m);
        var code = await NewDiscount(f, value: 200m);
        var c = shop.Anonymous();

        var direct = await Place(c, Body([Line(ids[0], 2), Line(ids[1], 1)], state: "27", discountCode: code));

        var res = await c.PostAsync("/store/carts", null);
        var b = await res.Json();
        var url = $"/store/carts/{b.GetProperty("id").GetGuid()}";
        var g = c;
        g.DefaultRequestHeaders.Add("X-Cart-Token", b.GetProperty("token").GetString());
        await Ok(SetLine(g, url, ids[0], 2));
        await Ok(SetLine(g, url, ids[1], 1));
        await Ok(g.PutAsJsonAsync($"{url}/discount", new { code }));
        var view = await Ok(g.PutAsJsonAsync($"{url}/state", new { stateCode = "27" }));
        var placed = await g.PostAsJsonAsync($"{url}/checkout", CheckoutBody(state: "27"));
        await Expect(placed, HttpStatusCode.Created);

        var a = await OrderRow(f, direct.GetProperty("number").GetString()!);
        var o = await OrderRow(f, (await placed.Json()).GetProperty("number").GetString()!);
        object Totals(Order x) => (x.Subtotal, x.DiscountCode, x.DiscountTotal, x.ShippingTotal, x.Total, x.TaxableTotal, x.CgstTotal, x.SgstTotal, x.IgstTotal,
            x.ShippingTaxable, x.ShippingIgst, x.PlaceOfSupply);
        Assert.Equal(Totals(a), Totals(o));
        Assert.Equal(99m, o.ShippingTotal);
        Assert.Equal(200m, o.DiscountTotal);
        Assert.Equal(a.Lines.OrderBy(l => l.Id).Select(l => (l.VariantId, l.Quantity, l.LineTotal, l.LineDiscount, l.TaxableValue, l.Igst)),
            o.Lines.OrderBy(l => l.Id).Select(l => (l.VariantId, l.Quantity, l.LineTotal, l.LineDiscount, l.TaxableValue, l.Igst)));
        // and the cart showed the same figures before checkout
        Assert.Equal(o.Total, view.GetProperty("total").GetDecimal());
        Assert.Equal(o.TaxableTotal, view.GetProperty("tax").GetProperty("taxableTotal").GetDecimal());
        Assert.Equal(o.IgstTotal, view.GetProperty("tax").GetProperty("igstTotal").GetDecimal());
    }

    [Fact]
    public async Task Cleanup_DeletesStaleGuestAndClosedCarts_KeepsFreshAndCustomerActive()
    {
        var v = await OneVariant(f);
        var (staleGuest, staleToken, staleUrl) = await NewCart(f);
        await Ok(SetLine(Guest(f, staleToken), staleUrl, v, 1));
        var (freshGuest, _, _) = await NewCart(f);
        var (closedOld, oldToken, oldUrl) = await NewCart(f);
        await Ok(SetLine(Guest(f, oldToken), oldUrl, v, 1));
        await Expect(await Guest(f, oldToken).PostAsJsonAsync($"{oldUrl}/checkout", CheckoutBody()), HttpStatusCode.Created);
        var (closedFresh, freshToken, freshUrl) = await NewCart(f);
        await Ok(SetLine(Guest(f, freshToken), freshUrl, v, 1));
        await Expect(await Guest(f, freshToken).PostAsJsonAsync($"{freshUrl}/checkout", CheckoutBody()), HttpStatusCode.Created);
        var (c, _) = await NewCustomer(f);
        var customerActive = (await Ok(SetLine(c, Me, v, 1))).GetProperty("id").GetGuid();

        var now = DateTimeOffset.UtcNow.AddHours(1); // the job's clock, passed in
        Guid[] old = [staleGuest, closedOld, customerActive];
        await Db(f, db => db.Carts.Where(x => old.Contains(x.Id)).ExecuteUpdateAsync(s => s.SetProperty(x => x.UpdatedAt, now.AddDays(-31))));
        // just inside the TTL: kept
        await Db(f, db => db.Carts.Where(x => x.Id == freshGuest).ExecuteUpdateAsync(s => s.SetProperty(x => x.UpdatedAt, now.AddDays(-29))));

        var deleted = await Db(f, db => CartCleanup.RunAsync(db, now, ttlDays: 30));
        Assert.True(deleted >= 2);
        var left = await Db(f, db => db.Carts.Where(x => new[] { staleGuest, freshGuest, closedOld, closedFresh, customerActive }.Contains(x.Id))
            .Select(x => x.Id).ToListAsync());
        Assert.Equal(new[] { freshGuest, closedFresh, customerActive }.Order(), left.Order());
        Assert.Equal(0, await Db(f, db => db.CartLines.CountAsync(l => l.CartId == staleGuest || l.CartId == closedOld))); // lines go too
    }
}
