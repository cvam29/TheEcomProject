using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Ecom.Api.Auth;
using Microsoft.EntityFrameworkCore;
using static Ecom.Api.Tests.CatalogHelpers;
using static Ecom.Api.Tests.OrderHelpers;

namespace Ecom.Api.Tests;

[Collection("api")]
public class CustomerOrderTests(ApiFactory f)
{
    private async Task<(string Number, string Token)> GuestOrder(string? email = null, decimal price = 100m)
    {
        var v = await OneVariant(f, price: price);
        var o = await Place(f.Anonymous(), Body([Line(v, 2)], email: email));
        return (o.GetProperty("number").GetString()!, o.GetProperty("accessToken").GetString()!);
    }

    [Fact]
    public async Task GuestLookup_WrongToken_404()
    {
        var (number, token) = await GuestOrder();
        var other = await GuestOrder();
        var c = f.Anonymous();
        foreach (var url in new[]
                 {
                     $"/store/orders/{number}?token={other.Token}", $"/store/orders/{number}?token={token[..^1]}", $"/store/orders/{number}",
                     $"/store/orders/{number}?token=", $"/store/orders/999999999?token={token}",
                 })
        {
            var res = await c.GetAsync(url);
            Assert.Equal(HttpStatusCode.NotFound, res.StatusCode);
        }
        // a wrong number and a wrong token look the same (apart from the per-request traceId)
        static async Task<string> Shape(HttpResponseMessage r)
        {
            var o = System.Text.Json.Nodes.JsonNode.Parse(await r.Content.ReadAsStringAsync())!.AsObject();
            o.Remove("traceId");
            return o.ToJsonString();
        }
        Assert.Equal(await Shape(await c.GetAsync($"/store/orders/999999999?token={token}")), await Shape(await c.GetAsync($"/store/orders/{number}?token={other.Token}")));
    }

    [Fact]
    public async Task GuestLookup_CorrectToken_200()
    {
        var (number, token) = await GuestOrder(price: 1180m);
        var res = await f.Anonymous().GetAsync($"/store/orders/{number}?token={Uri.EscapeDataString(token)}");
        Assert.Equal(HttpStatusCode.OK, res.StatusCode);
        var o = await res.Json();
        Assert.Equal(number, o.GetProperty("number").GetString());
        Assert.Equal("Pending", o.GetProperty("status").GetString());
        Assert.Equal("Unpaid", o.GetProperty("paymentStatus").GetString());
        Assert.Equal("COD", o.GetProperty("paymentMethod").GetString());
        Assert.Equal(2360m, o.GetProperty("subtotal").GetDecimal());
        Assert.Equal(2360m, o.GetProperty("total").GetDecimal());
        Assert.Equal(2360m, o.GetProperty("balanceDue").GetDecimal());
        Assert.Equal(0m, o.GetProperty("amountPaid").GetDecimal());
        var line = o.GetProperty("lines")[0];
        Assert.Equal(2, line.GetProperty("quantity").GetInt32());
        Assert.Equal(1180m, line.GetProperty("unitPrice").GetDecimal());
        Assert.Equal(2000m, line.GetProperty("taxableValue").GetDecimal());
        Assert.Equal(180m, line.GetProperty("cgst").GetDecimal());
        var tax = o.GetProperty("tax");
        Assert.Equal(2000m, tax.GetProperty("taxableTotal").GetDecimal());
        Assert.Equal(180m, tax.GetProperty("sgstTotal").GetDecimal());
        Assert.Equal("29", o.GetProperty("placeOfSupply").GetString());
        Assert.Equal("Bengaluru", o.GetProperty("shippingAddress").GetProperty("city").GetString());
        Assert.False(o.TryGetProperty("accessToken", out _));
        Assert.False(o.TryGetProperty("userId", out _));
    }

    [Fact]
    public async Task MeOrders_OnlyOwn()
    {
        var v = await OneVariant(f);
        var (a, aEmail) = await NewCustomer(f);
        var (b, _) = await NewCustomer(f);
        var mine = (await Place(a, Body([Line(v)], email: aEmail))).GetProperty("number").GetString()!;
        var guestSameEmail = (await Place(f.Anonymous(), Body([Line(v)], email: aEmail))).GetProperty("number").GetString()!;
        var theirs = (await Place(b, Body([Line(v)]))).GetProperty("number").GetString()!;

        var page = await (await a.GetAsync("/store/me/orders")).Json();
        var numbers = page.GetProperty("items").EnumerateArray().Select(i => i.GetProperty("number").GetString()!).ToArray();
        Assert.Equal([mine], numbers);
        Assert.Equal(1, page.GetProperty("total").GetInt32());
        var item = page.GetProperty("items")[0];
        Assert.Equal("Pending", item.GetProperty("status").GetString());
        Assert.Equal(100m, item.GetProperty("total").GetDecimal());

        Assert.Equal(HttpStatusCode.OK, (await a.GetAsync($"/store/me/orders/{mine}")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await a.GetAsync($"/store/me/orders/{theirs}")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await a.GetAsync($"/store/me/orders/{guestSameEmail}")).StatusCode);
    }

    [Fact]
    public async Task MeRoutes_Staff_403_Anonymous_401()
    {
        var staff = await f.ClientAs("staff@demo.local");
        Assert.Equal(HttpStatusCode.Forbidden, (await staff.GetAsync("/store/me/orders")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await staff.GetAsync("/store/me/addresses")).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await f.Anonymous().GetAsync("/store/me/orders")).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await f.NoKey().GetAsync("/store/orders/1001?token=x")).StatusCode);
    }

    [Fact]
    public async Task EditingSavedAddress_DoesNotChangePastOrder()
    {
        var v = await OneVariant(f);
        var (c, email) = await NewCustomer(f);
        var a = await (await c.PostAsJsonAsync("/store/me/addresses", new { fullName = "Meera", phone = "9000000003", line1 = "Old Road", city = "Mysuru", stateCode = "29", pincode = "570001" })).Json();
        var id = a.GetProperty("id").GetGuid();
        var number = (await Place(c, new { lines = new[] { Line(v) }, email, addressId = id, paymentMethod = "COD" })).GetProperty("number").GetString()!;

        Assert.Equal(HttpStatusCode.OK, (await c.PutAsJsonAsync($"/store/me/addresses/{id}",
            new { fullName = "Meera S", phone = "9000000004", line1 = "New Road", city = "Chennai", stateCode = "33", pincode = "600001" })).StatusCode);
        var o = await (await c.GetAsync($"/store/me/orders/{number}")).Json();
        Assert.Equal("Old Road", o.GetProperty("shippingAddress").GetProperty("line1").GetString());
        Assert.Equal("29", o.GetProperty("placeOfSupply").GetString());

        Assert.Equal(HttpStatusCode.NoContent, (await c.DeleteAsync($"/store/me/addresses/{id}")).StatusCode);
        Assert.Equal("Mysuru", (await OrderRow(f, number)).ShippingAddress.City);
    }

    [Fact]
    public async Task AdminOrders_FromTo_NeverA500()
    {
        var owner = await f.ClientAs("owner@demo.local");
        var today = Ecom.Api.Features.Invoices.IndiaTime.Today(DateTimeOffset.UtcNow).ToString("yyyy-MM-dd");
        Assert.Equal(HttpStatusCode.OK, (await owner.GetAsync($"/admin/orders?from={today}&to={today}")).StatusCode);
        // from/to are IST calendar days (yyyy-MM-dd); a timestamp with an offset is a 400, never a 500.
        var stamp = Uri.EscapeDataString("2026-12-01T00:00:00+05:30");
        Assert.Equal(HttpStatusCode.BadRequest, (await owner.GetAsync($"/admin/orders?from={stamp}&to={stamp}")).StatusCode);
    }

    [Fact]
    public async Task AdminOrders_IsGuest_TrueOnlyWithoutAccount()
    {
        var v = await OneVariant(f);
        var (c, email) = await NewCustomer(f);
        var mine = (await Place(c, Body([Line(v)], email: email))).GetProperty("number").GetString()!;
        var (guest, _) = await GuestOrder();
        var owner = await f.ClientAs("owner@demo.local");

        async Task<bool> IsGuest(string number) =>
            (await (await owner.GetAsync($"/admin/orders?q=%23{number}")).Json()).GetProperty("items")[0].GetProperty("isGuest").GetBoolean();
        Assert.False(await IsGuest(mine));
        Assert.True(await IsGuest(guest));
    }

    [Fact]
    public async Task AdminOrders_SearchByEmail()
    {
        var email = $"Search-{Guid.NewGuid():N}@Example.com";
        var (number, _) = await GuestOrder(email);
        var owner = await f.ClientAs("owner@demo.local");

        var page = await (await owner.GetAsync($"/admin/orders?q={Uri.EscapeDataString(email.ToLowerInvariant()[..20])}&status=Pending")).Json();
        var item = Assert.Single(page.GetProperty("items").EnumerateArray());
        Assert.Equal(number, item.GetProperty("number").GetString());
        Assert.Equal(email, item.GetProperty("email").GetString());
        Assert.Equal("Pending", item.GetProperty("status").GetString());
        Assert.Equal("Unpaid", item.GetProperty("paymentStatus").GetString());
        Assert.Equal("Asha Rao", item.GetProperty("customerName").GetString());
        Assert.Equal(200m, item.GetProperty("total").GetDecimal());
        Assert.Equal(200m, item.GetProperty("balanceDue").GetDecimal());
        Assert.Equal(2, item.GetProperty("itemCount").GetInt32());

        // by number (with or without '#'), and the other filters
        Assert.Equal(number, (await (await owner.GetAsync($"/admin/orders?q=%23{number}")).Json()).GetProperty("items")[0].GetProperty("number").GetString());
        Assert.Equal(0, (await (await owner.GetAsync($"/admin/orders?q={Uri.EscapeDataString(email)}&status=Shipped")).Json()).GetProperty("total").GetInt32());
        Assert.Equal(0, (await (await owner.GetAsync($"/admin/orders?q={Uri.EscapeDataString(email)}&paymentStatus=Paid")).Json()).GetProperty("total").GetInt32());
        var today = DateTime.UtcNow.AddHours(5.5).ToString("yyyy-MM-dd");
        var dated = await owner.GetAsync($"/admin/orders?q={Uri.EscapeDataString(email)}&from={today}&to={today}");
        Assert.True(dated.IsSuccessStatusCode, await dated.Content.ReadAsStringAsync());
        Assert.Equal(1, (await dated.Json()).GetProperty("total").GetInt32());
        Assert.Equal(0, (await (await owner.GetAsync($"/admin/orders?q={Uri.EscapeDataString(email)}&to=2020-01-01")).Json()).GetProperty("total").GetInt32());

        // newest first, paged
        var all = await (await owner.GetAsync("/admin/orders?pageSize=5")).Json();
        Assert.Equal(5, all.GetProperty("pageSize").GetInt32());
        var created = all.GetProperty("items").EnumerateArray().Select(i => i.GetProperty("createdAt").GetDateTimeOffset()).ToList();
        Assert.Equal(created.OrderDescending(), created);

        Assert.Equal(HttpStatusCode.OK, (await (await f.ClientAs("staff@demo.local")).GetAsync("/admin/orders")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await (await UserWith(f, Permissions.ProductsView)).GetAsync("/admin/orders")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await (await f.ClientAs("customer@demo.local")).GetAsync("/admin/orders")).StatusCode);
    }

    [Fact]
    public async Task ProductDelete_WithOrders_409()
    {
        var owner = await f.ClientAs("owner@demo.local");
        var type = await ProductHelpers.NewType(owner);
        var cat = await ProductHelpers.NewCategory(owner);
        var p = await ProductHelpers.Create(owner, ProductHelpers.Body(type, cat, [ProductHelpers.Variant(), ProductHelpers.Variant()]));
        var id = p.GetProperty("id").GetGuid();
        var sold = p.GetProperty("variants")[0];
        var unsold = p.GetProperty("variants")[1];
        await Place(f.Anonymous(), Body([Line(sold.GetProperty("id").GetGuid())]));

        await AssertConflict(await owner.DeleteAsync($"/admin/products/{id}"), "in_use");

        // removing the sold variant in a PUT is refused too; removing the unsold one is fine
        object V(JsonElement v) => new { id = v.GetProperty("id").GetGuid(), sku = v.GetProperty("sku").GetString(), name = "Default", options = new { Size = "M" },
            price = 100m, stock = v.GetProperty("stock").GetInt32(), trackInventory = true, lowStockThreshold = 5, version = v.GetProperty("version").GetUInt32() };
        var current = await (await owner.GetAsync($"/admin/products/{id}")).Json();
        sold = current.GetProperty("variants")[0];
        unsold = current.GetProperty("variants")[1];
        await AssertConflict(await owner.PutAsJsonAsync($"/admin/products/{id}", ProductHelpers.Body(type, cat, [V(unsold)])), "in_use");
        Assert.Equal(HttpStatusCode.OK, (await owner.PutAsJsonAsync($"/admin/products/{id}", ProductHelpers.Body(type, cat, [V(sold)]))).StatusCode);
        Assert.Equal(1, await Db(f, db => db.ProductVariants.CountAsync(v => v.ProductId == id)));
    }
}
