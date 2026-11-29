using System.Net;
using System.Net.Http.Json;
using Ecom.Api.Data;
using Microsoft.EntityFrameworkCore;
using static Ecom.Api.Tests.CartHelpers;
using static Ecom.Api.Tests.CatalogHelpers;
using static Ecom.Api.Tests.OrderHelpers;

namespace Ecom.Api.Tests;

[Collection("api")]
public class CustomerCancelTests(ApiFactory f)
{
    private const string Text = "Cancelled by the customer";

    private static string Cancel(string number) => $"/store/me/orders/{number}/cancel";

    private async Task<(HttpClient Client, string Email, string Number, Guid Variant)> CustomerOrder(int qty = 2)
    {
        var v = await OneVariant(f, stock: 10);
        var (c, email) = await NewCustomer(f);
        var number = (await Place(c, Body([Line(v, qty)], email: email))).GetProperty("number").GetString()!;
        return (c, email, number, v);
    }

    private Task<List<OrderEvent>> Events(string number) =>
        Db(f, db => db.OrderEvents.AsNoTracking().Where(e => db.Orders.Any(o => o.Id == e.OrderId && o.Number == number) && e.Text == Text).ToListAsync());

    [Fact]
    public async Task CustomerCancel_Pending_Unpaid_CancelsAndRestocks()
    {
        var (c, email, number, v) = await CustomerOrder(qty: 2);
        Assert.Equal(8, await Stock(f, v));

        var o = await Ok(c.PostAsync(Cancel(number), null));
        Assert.Equal("Cancelled", o.GetProperty("status").GetString());
        Assert.Equal(0m, o.GetProperty("balanceDue").GetDecimal());
        Assert.Equal(10, await Stock(f, v));
        var e = Assert.Single(await Events(number));
        Assert.Equal((OrderEventKind.Status, await f.UserIdAsync(email)), (e.Kind, e.ByUserId));
        Assert.Equal(OrderStatus.Cancelled, (await OrderRow(f, number)).Status);

        await AssertConflict(await c.PostAsync(Cancel(number), null), "invalid_transition"); // never restocks twice
        Assert.Equal(10, await Stock(f, v));
    }

    [Fact]
    public async Task CustomerCancel_Confirmed_409_invalid_transition()
    {
        var (c, _, number, v) = await CustomerOrder();
        var owner = await f.ClientAs("owner@demo.local");
        await Ok(owner.PatchAsJsonAsync($"/admin/orders/{number}/status", new { status = "Confirmed" }));
        await AssertConflict(await c.PostAsync(Cancel(number), null), "invalid_transition");
        Assert.Equal(OrderStatus.Confirmed, (await OrderRow(f, number)).Status);
        Assert.Equal(8, await Stock(f, v));
    }

    [Fact]
    public async Task CustomerCancel_MoneyHeld_409_money_held()
    {
        var (c, _, number, v) = await CustomerOrder();
        var owner = await f.ClientAs("owner@demo.local");
        await Expect(await owner.PostAsJsonAsync($"/admin/orders/{number}/payments", new { method = "UPI", amount = 50m, result = "Successful" }),
            HttpStatusCode.Created);
        await AssertConflict(await c.PostAsync(Cancel(number), null), "money_held");
        Assert.Equal(OrderStatus.Pending, (await OrderRow(f, number)).Status);
        Assert.Equal(8, await Stock(f, v));
        Assert.Empty(await Events(number));
    }

    [Fact]
    public async Task CustomerCancel_OtherCustomersOrder_404()
    {
        var (a, email, number, v) = await CustomerOrder();
        var (b, _) = await NewCustomer(f);
        await Expect(await b.PostAsync(Cancel(number), null), HttpStatusCode.NotFound);
        // a guest order sent to the customer's email isn't theirs either
        var guest = (await Place(f.Anonymous(), Body([Line(v)], email: email))).GetProperty("number").GetString()!;
        await Expect(await a.PostAsync(Cancel(guest), null), HttpStatusCode.NotFound);
        await Expect(await a.PostAsync(Cancel("999999999"), null), HttpStatusCode.NotFound);
        await Expect(await (await f.ClientAs("staff@demo.local")).PostAsync(Cancel(number), null), HttpStatusCode.Forbidden);
        Assert.Equal(OrderStatus.Pending, (await OrderRow(f, number)).Status);
        Assert.Equal(OrderStatus.Pending, (await OrderRow(f, guest)).Status);
    }

    [Fact]
    public async Task GuestCancel_WithToken_Works_WrongToken_404()
    {
        var v = await OneVariant(f, stock: 10);
        var placed = await Place(f.Anonymous(), Body([Line(v, 3)]));
        var number = placed.GetProperty("number").GetString()!;
        var token = placed.GetProperty("accessToken").GetString()!;
        var other = (await Place(f.Anonymous(), Body([Line(v)]))).GetProperty("accessToken").GetString()!;
        var c = f.Anonymous();

        foreach (var url in new[] { $"/store/orders/{number}/cancel?token={other}", $"/store/orders/{number}/cancel", $"/store/orders/{number}/cancel?token=",
                     $"/store/orders/999999999/cancel?token={token}" })
            await Expect(await c.PostAsync(url, null), HttpStatusCode.NotFound);
        Assert.Equal(6, await Stock(f, v));

        var o = await Ok(c.PostAsync($"/store/orders/{number}/cancel?token={Uri.EscapeDataString(token)}", null));
        Assert.Equal("Cancelled", o.GetProperty("status").GetString());
        Assert.Equal(9, await Stock(f, v));
        var e = Assert.Single(await Events(number));
        Assert.Null(e.ByUserId);
        await AssertConflict(await c.PostAsync($"/store/orders/{number}/cancel?token={Uri.EscapeDataString(token)}", null), "invalid_transition");
    }

    [Fact]
    public async Task MeOrders_StatusFilter()
    {
        var (c, email, first, v) = await CustomerOrder();
        var second = (await Place(c, Body([Line(v)], email: email))).GetProperty("number").GetString()!;
        await Ok(c.PostAsync(Cancel(first), null));

        string[] Numbers(System.Text.Json.JsonElement page) => page.GetProperty("items").EnumerateArray().Select(i => i.GetProperty("number").GetString()!).ToArray();
        var cancelled = await Ok(c.GetAsync("/store/me/orders?status=Cancelled"));
        Assert.Equal([first], Numbers(cancelled));
        Assert.Equal(1, cancelled.GetProperty("total").GetInt32());
        Assert.Equal([second], Numbers(await Ok(c.GetAsync("/store/me/orders?status=Pending"))));
        Assert.Empty(Numbers(await Ok(c.GetAsync("/store/me/orders?status=Shipped"))));
        Assert.Equal([second, first], Numbers(await Ok(c.GetAsync("/store/me/orders"))));
        await Expect(await c.GetAsync("/store/me/orders?status=Bogus"), HttpStatusCode.BadRequest);
    }
}
