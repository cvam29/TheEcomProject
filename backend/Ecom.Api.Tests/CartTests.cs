using System.Net;
using System.Net.Http.Json;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Ecom.Api.Data;
using Microsoft.EntityFrameworkCore;
using static Ecom.Api.Tests.CartHelpers;
using static Ecom.Api.Tests.CatalogHelpers;
using static Ecom.Api.Tests.OrderHelpers;

namespace Ecom.Api.Tests;

internal static class CartHelpers
{
    public const string Me = "/store/me/cart";

    /// <summary>POST /store/carts; returns the id, the token and the cart URL.</summary>
    public static async Task<(Guid Id, string Token, string Url)> NewCart(ApiFactory f)
    {
        var res = await f.Anonymous().PostAsync("/store/carts", null);
        await Expect(res, HttpStatusCode.Created);
        var b = await res.Json();
        var id = b.GetProperty("id").GetGuid();
        return (id, b.GetProperty("token").GetString()!, $"/store/carts/{id}");
    }

    /// <summary>A keyed client that sends the guest cart token.</summary>
    public static HttpClient Guest(ApiFactory f, string token)
    {
        var c = f.Anonymous();
        c.DefaultRequestHeaders.Add("X-Cart-Token", token);
        return c;
    }

    public static Task<HttpResponseMessage> SetLine(HttpClient c, string cart, Guid variantId, int qty) =>
        c.PutAsJsonAsync($"{cart}/lines/{variantId}", new { qty });

    public static async Task Expect(HttpResponseMessage r, HttpStatusCode code) =>
        Assert.True(r.StatusCode == code, $"expected {(int)code}, got {(int)r.StatusCode}: {await r.Content.ReadAsStringAsync()}");

    /// <summary>Asserts 200 and returns the body.</summary>
    public static async Task<JsonElement> Ok(Task<HttpResponseMessage> call)
    {
        var r = await call;
        await Expect(r, HttpStatusCode.OK);
        return await r.Json();
    }

    public static Dictionary<Guid, int> Qtys(JsonElement cart) =>
        cart.GetProperty("lines").EnumerateArray().ToDictionary(l => l.GetProperty("variantId").GetGuid(), l => l.GetProperty("qty").GetInt32());

    public static object CheckoutBody(string? email = null, string state = "29", string paymentMethod = "COD", string? buyerGstin = null) =>
        new { email = email ?? GuestEmail(), address = Addr(state), paymentMethod, buyerGstin };

    public static Task<Cart> CartRow(ApiFactory f, Guid id) => Db(f, db => db.Carts.AsNoTracking().Include(c => c.Lines).SingleAsync(c => c.Id == id));
}

[Collection("api")]
public class CartTests(ApiFactory f)
{
    [Fact]
    public async Task GuestCart_Create_ReturnsIdAndToken_EmptyTotals()
    {
        var res = await f.Anonymous().PostAsync("/store/carts", null);
        await Expect(res, HttpStatusCode.Created);
        var b = await res.Json();
        var id = b.GetProperty("id").GetGuid();
        Assert.Equal($"/store/carts/{id}", res.Headers.Location!.OriginalString);
        Assert.Matches("^[A-Za-z0-9_-]{43}$", b.GetProperty("token").GetString()!); // 32 bytes, base64url
        Assert.Equal("Active", b.GetProperty("status").GetString());
        Assert.Empty(b.GetProperty("lines").EnumerateArray());
        Assert.Empty(b.GetProperty("errors").EnumerateArray());
        foreach (var p in new[] { "subtotal", "discountTotal", "shippingTotal", "total" }) Assert.Equal(0m, b.GetProperty(p).GetDecimal());
        Assert.Equal(JsonValueKind.Null, b.GetProperty("tax").ValueKind);

        var got = await Ok(Guest(f, b.GetProperty("token").GetString()!).GetAsync($"/store/carts/{id}"));
        Assert.Equal(id, got.GetProperty("id").GetGuid());
        Assert.False(got.TryGetProperty("token", out _)); // only on create
    }

    [Fact]
    public async Task GuestCart_WrongToken_404_SameAsWrongId()
    {
        var (id, token, url) = await NewCart(f);
        var (_, other, _) = await NewCart(f);
        var responses = new[]
        {
            await Guest(f, other).GetAsync(url), await Guest(f, token[..^1]).GetAsync(url), await f.Anonymous().GetAsync(url),
            await Guest(f, token).GetAsync($"/store/carts/{Guid.NewGuid()}"),
            await SetLine(Guest(f, other), url, Guid.NewGuid(), 1), await Guest(f, other).DeleteAsync($"{url}/lines"),
        };
        foreach (var r in responses) await Expect(r, HttpStatusCode.NotFound);
        static async Task<string> Shape(HttpResponseMessage r)
        {
            var o = System.Text.Json.Nodes.JsonNode.Parse(await r.Content.ReadAsStringAsync())!.AsObject();
            o.Remove("traceId");
            return o.ToJsonString();
        }
        Assert.Equal(await Shape(responses[0]), await Shape(responses[3]));
        Assert.Equal(HttpStatusCode.OK, (await Guest(f, token).GetAsync(url)).StatusCode);
        Assert.Equal(id, (await CartRow(f, id)).Id);
    }

    [Fact]
    public async Task GuestCart_TokenStoredHashed()
    {
        var (id, token, _) = await NewCart(f);
        var row = await Db(f, db => db.Database.SqlQuery<string>($"SELECT row_to_json(c)::text AS \"Value\" FROM \"Carts\" c WHERE c.\"Id\" = {id}").SingleAsync());
        Assert.DoesNotContain(token, row);
        Assert.Equal(SHA256.HashData(Encoding.UTF8.GetBytes(token)), (await CartRow(f, id)).TokenHash);
    }

    [Fact]
    public async Task Cart_SetLine_AddsUpdatesAndZeroRemoves()
    {
        var ids = await Product(f, [250m, 99.5m]);
        var (_, token, url) = await NewCart(f);
        var g = Guest(f, token);

        var cart = await Ok(SetLine(g, url, ids[0], 2));
        var line = Assert.Single(cart.GetProperty("lines").EnumerateArray());
        Assert.Equal(ids[0], line.GetProperty("variantId").GetGuid());
        Assert.Equal(2, line.GetProperty("qty").GetInt32());
        Assert.Equal(250m, line.GetProperty("unitPrice").GetDecimal());
        Assert.Equal(500m, line.GetProperty("lineTotal").GetDecimal());
        Assert.Equal("Default", line.GetProperty("variantName").GetString());
        Assert.StartsWith("Product", line.GetProperty("productName").GetString());
        var slug = await Db(f, db => db.ProductVariants.Where(v => v.Id == ids[0]).Join(db.Products, v => v.ProductId, p => p.Id, (v, p) => p.Slug).SingleAsync());
        Assert.Equal(slug, line.GetProperty("productSlug").GetString());
        Assert.Equal(JsonValueKind.Null, line.GetProperty("image").ValueKind); // the helper's products have no images
        Assert.Equal("InStock", line.GetProperty("availability").GetString());
        Assert.Equal(500m, cart.GetProperty("total").GetDecimal());

        cart = await Ok(SetLine(g, url, ids[1], 1));
        cart = await Ok(SetLine(g, url, ids[0], 5)); // sets, not adds
        Assert.Equal(new Dictionary<Guid, int> { [ids[0]] = 5, [ids[1]] = 1 }, Qtys(cart));
        Assert.Equal([ids[0], ids[1]], cart.GetProperty("lines").EnumerateArray().Select(l => l.GetProperty("variantId").GetGuid())); // order added
        Assert.Equal(1349.5m, cart.GetProperty("subtotal").GetDecimal());

        cart = await Ok(SetLine(g, url, ids[0], 0));
        Assert.Equal(new Dictionary<Guid, int> { [ids[1]] = 1 }, Qtys(cart));
        cart = await Ok(SetLine(g, url, ids[0], 0)); // removing an absent line is a no-op
        Assert.Single(cart.GetProperty("lines").EnumerateArray());

        cart = await Ok(g.DeleteAsync($"{url}/lines"));
        Assert.Empty(cart.GetProperty("lines").EnumerateArray());
        Assert.Equal(0m, cart.GetProperty("total").GetDecimal());
    }

    [Fact]
    public async Task Cart_RepricesLive_AfterPriceChange()
    {
        var v = await OneVariant(f, price: 100m);
        var (_, token, url) = await NewCart(f);
        var g = Guest(f, token);
        Assert.Equal(300m, (await Ok(SetLine(g, url, v, 3))).GetProperty("total").GetDecimal());
        await Db(f, db => db.ProductVariants.Where(x => x.Id == v).ExecuteUpdateAsync(s => s.SetProperty(x => x.Price, 120.25m)));
        var cart = await Ok(g.GetAsync(url));
        Assert.Equal(120.25m, cart.GetProperty("lines")[0].GetProperty("unitPrice").GetDecimal());
        Assert.Equal(360.75m, cart.GetProperty("total").GetDecimal());
    }

    [Fact]
    public async Task Cart_UnknownVariant_400()
    {
        var (id, token, url) = await NewCart(f);
        var res = await SetLine(Guest(f, token), url, Guid.NewGuid(), 1);
        await Expect(res, HttpStatusCode.BadRequest);
        Assert.True((await res.Json()).GetProperty("errors").TryGetProperty("variantId", out _));
        Assert.Empty((await CartRow(f, id)).Lines);
    }

    [Fact]
    public async Task Cart_OverLimits_400()
    {
        var ids = await Product(f, Enumerable.Range(1, 101).Select(i => (decimal)i).ToArray(), stock: 20000);
        var (id, token, url) = await NewCart(f);
        var g = Guest(f, token);
        foreach (var qty in new[] { 10_001, -1 }) await Expect(await SetLine(g, url, ids[0], qty), HttpStatusCode.BadRequest);
        await Expect(await g.PutAsJsonAsync($"{url}/lines/{ids[0]}", new { }), HttpStatusCode.BadRequest); // qty missing
        await Ok(SetLine(g, url, ids[0], 10_000));

        // 100 lines is the limit (filled straight into the DB to keep the test quick)
        await Db(f, async db =>
        {
            db.CartLines.AddRange(ids.Skip(1).Take(99).Select(v => new CartLine { CartId = id, VariantId = v, Qty = 1 }));
            return await db.SaveChangesAsync();
        });
        Assert.Equal(100, (await Ok(g.GetAsync(url))).GetProperty("lines").GetArrayLength());
        await Expect(await SetLine(g, url, ids[100], 1), HttpStatusCode.BadRequest);
        await Ok(SetLine(g, url, ids[1], 2)); // changing an existing line is fine at the limit
    }

    [Fact]
    public async Task Cart_OutOfStockLine_ShowsLineError()
    {
        var few = await OneVariant(f, price: 10m, stock: 2);
        var none = await OneVariant(f, price: 20m, stock: 0);
        var ok = await OneVariant(f, price: 50m);
        var later = await OneVariant(f, price: 70m);
        var (_, token, url) = await NewCart(f);
        var g = Guest(f, token);
        await Ok(SetLine(g, url, few, 3));
        await Ok(SetLine(g, url, none, 1));
        await Ok(SetLine(g, url, ok, 1));
        await Ok(SetLine(g, url, later, 1));
        // a product archived after it was added just shows a line error
        await Db(f, db => db.Products.Where(p => db.ProductVariants.Any(v => v.Id == later && v.ProductId == p.Id))
            .ExecuteUpdateAsync(s => s.SetProperty(p => p.Status, ProductStatus.Archived)));

        var cart = await Ok(g.GetAsync(url));
        var lines = cart.GetProperty("lines").EnumerateArray().ToDictionary(l => l.GetProperty("variantId").GetGuid());
        Assert.Equal(4, lines.Count); // error lines stay in the cart
        Assert.Equal("insufficient_stock", lines[few].GetProperty("error").GetString());
        Assert.Equal("Low", lines[few].GetProperty("availability").GetString());
        Assert.Equal("out_of_stock", lines[none].GetProperty("error").GetString());
        Assert.Equal("OutOfStock", lines[none].GetProperty("availability").GetString());
        Assert.Equal("inactive", lines[later].GetProperty("error").GetString());
        Assert.Equal(JsonValueKind.Null, lines[ok].GetProperty("error").ValueKind);
        var errors = cart.GetProperty("errors").EnumerateArray().ToDictionary(e => e.GetProperty("variantId").GetGuid(), e => e.GetProperty("code").GetString());
        Assert.Equal(new Dictionary<Guid, string?> { [few] = "insufficient_stock", [none] = "out_of_stock", [later] = "inactive" }, errors);
        Assert.Equal(50m, cart.GetProperty("subtotal").GetDecimal()); // only sellable lines count
        Assert.Equal(50m, cart.GetProperty("total").GetDecimal());
    }

    [Fact]
    public async Task Cart_Discount_AppliesAndReportsError()
    {
        var v = await OneVariant(f, price: 500m);
        var code = await NewDiscount(f, value: 100m);
        var (_, token, url) = await NewCart(f);
        var g = Guest(f, token);
        await Ok(SetLine(g, url, v, 1));

        var cart = await Ok(g.PutAsJsonAsync($"{url}/discount", new { code = $" {code.ToLowerInvariant()} " }));
        Assert.Equal(code, cart.GetProperty("discountCode").GetString());
        Assert.Equal(100m, cart.GetProperty("discountTotal").GetDecimal());
        Assert.Equal(JsonValueKind.Null, cart.GetProperty("discountError").ValueKind);
        Assert.Equal(400m, cart.GetProperty("total").GetDecimal());

        var expired = await NewDiscount(f, value: 50m);
        await Db(f, db => db.Discounts.Where(d => d.Code == expired).ExecuteUpdateAsync(s => s.SetProperty(d => d.EndsAt, DateTimeOffset.UtcNow.AddDays(-1))));
        cart = await Ok(g.PutAsJsonAsync($"{url}/discount", new { code = expired }));
        Assert.Equal(expired, cart.GetProperty("discountCode").GetString());
        Assert.Equal("expired", cart.GetProperty("discountError").GetString());
        Assert.Equal(0m, cart.GetProperty("discountTotal").GetDecimal());
        Assert.Equal(500m, cart.GetProperty("total").GetDecimal());

        await Expect(await g.PutAsJsonAsync($"{url}/discount", new { code = "  " }), HttpStatusCode.BadRequest);
        await Expect(await g.PutAsJsonAsync($"{url}/discount", new { code = new string('A', 51) }), HttpStatusCode.BadRequest);

        cart = await Ok(g.DeleteAsync($"{url}/discount"));
        Assert.Equal(JsonValueKind.Null, cart.GetProperty("discountCode").ValueKind);
        Assert.Equal(JsonValueKind.Null, cart.GetProperty("discountError").ValueKind);
        Assert.Equal(500m, cart.GetProperty("total").GetDecimal());
    }

    [Fact]
    public async Task Cart_State_AddsGstSplit_UnknownState400()
    {
        var v = await OneVariant(f, price: 1180m, gst: 18m);
        var (id, token, url) = await NewCart(f);
        var g = Guest(f, token);
        await Ok(SetLine(g, url, v, 1));

        var cart = await Ok(g.PutAsJsonAsync($"{url}/state", new { stateCode = "29" }));
        Assert.Equal("29", cart.GetProperty("stateCode").GetString());
        var tax = cart.GetProperty("tax");
        Assert.Equal(1000m, tax.GetProperty("taxableTotal").GetDecimal());
        Assert.Equal(90m, tax.GetProperty("cgstTotal").GetDecimal());
        Assert.Equal(90m, tax.GetProperty("sgstTotal").GetDecimal());
        Assert.Equal(0m, tax.GetProperty("igstTotal").GetDecimal());

        tax = (await Ok(g.PutAsJsonAsync($"{url}/state", new { stateCode = "27" }))).GetProperty("tax");
        Assert.Equal(0m, tax.GetProperty("cgstTotal").GetDecimal());
        Assert.Equal(180m, tax.GetProperty("igstTotal").GetDecimal());

        foreach (var bad in new[] { "99", "KA", "" })
            await Expect(await g.PutAsJsonAsync($"{url}/state", new { stateCode = bad }), HttpStatusCode.BadRequest);
        Assert.Equal("27", (await CartRow(f, id)).StateCode);

        cart = await Ok(g.DeleteAsync($"{url}/state"));
        Assert.Equal(JsonValueKind.Null, cart.GetProperty("stateCode").ValueKind);
        Assert.Equal(JsonValueKind.Null, cart.GetProperty("tax").ValueKind);
    }

    [Fact]
    public async Task MeCart_CreatedOnFirstUse_OnePerCustomer()
    {
        var (c, email) = await NewCustomer(f);
        var uid = await f.UserIdAsync(email);
        Assert.Equal(0, await Db(f, db => db.Carts.CountAsync(x => x.UserId == uid)));

        // parallel first use: every call gets the same cart, never a 500
        var responses = await Task.WhenAll(Enumerable.Range(0, 6).Select(_ => c.GetAsync(Me)));
        foreach (var r in responses) await Expect(r, HttpStatusCode.OK);
        var ids = await Task.WhenAll(responses.Select(async r => (await r.Json()).GetProperty("id").GetGuid()));
        Assert.Single(ids.Distinct());
        var cart = await CartRow(f, ids[0]);
        Assert.Equal((uid, CartStatus.Active, (byte[]?)null), (cart.UserId, cart.Status, cart.TokenHash));
        Assert.Equal(1, await Db(f, db => db.Carts.CountAsync(x => x.UserId == uid)));

        var v = await OneVariant(f);
        Assert.Equal(1, Qtys(await Ok(SetLine(c, Me, v, 1)))[v]);
        Assert.Equal(ids[0], (await Ok(c.GetAsync(Me))).GetProperty("id").GetGuid());
    }

    [Fact]
    public async Task MeCart_StaffToken_403()
    {
        var staff = await f.ClientAs("staff@demo.local");
        await Expect(await staff.GetAsync(Me), HttpStatusCode.Forbidden);
        await Expect(await SetLine(staff, Me, Guid.NewGuid(), 1), HttpStatusCode.Forbidden);
        await Expect(await f.Anonymous().GetAsync(Me), HttpStatusCode.Unauthorized);
        await Expect(await f.NoKey().PostAsync("/store/carts", null), HttpStatusCode.Unauthorized);
    }

    [Fact]
    public async Task GuestCartRoutes_CannotReachCustomerCart_404()
    {
        var (c, _) = await NewCustomer(f);
        var id = (await Ok(c.GetAsync(Me))).GetProperty("id").GetGuid();
        var (_, someToken, _) = await NewCart(f);
        foreach (var client in new[] { f.Anonymous(), Guest(f, someToken), Guest(f, ""), c })
        {
            await Expect(await client.GetAsync($"/store/carts/{id}"), HttpStatusCode.NotFound);
            await Expect(await client.PostAsJsonAsync($"/store/carts/{id}/checkout", CheckoutBody()), HttpStatusCode.NotFound);
        }
    }

    [Fact]
    public async Task Merge_AddsQuantities_CapsAtMax_MarksGuestMerged()
    {
        var vs = await Product(f, [10m, 20m, 30m], stock: 20_000);
        var code = await NewDiscount(f, value: 5m);
        var (c, _) = await NewCustomer(f);
        await Ok(SetLine(c, Me, vs[0], 2));
        await Ok(SetLine(c, Me, vs[1], 9_999));

        var (gid, token, url) = await NewCart(f);
        var g = Guest(f, token);
        await Ok(SetLine(g, url, vs[0], 3));
        await Ok(SetLine(g, url, vs[1], 5));
        await Ok(SetLine(g, url, vs[2], 1));
        await Ok(g.PutAsJsonAsync($"{url}/discount", new { code }));

        var merged = await Ok(c.PostAsJsonAsync($"{Me}/merge", new { cartId = gid, token }));
        Assert.Equal(new Dictionary<Guid, int> { [vs[0]] = 5, [vs[1]] = 10_000, [vs[2]] = 1 }, Qtys(merged));
        Assert.Equal(code, merged.GetProperty("discountCode").GetString()); // taken over: the customer's cart had none
        Assert.Equal(merged.GetProperty("id").GetGuid(), (await Ok(c.GetAsync(Me))).GetProperty("id").GetGuid());

        var guest = await Ok(g.GetAsync(url));
        Assert.Equal("Merged", guest.GetProperty("status").GetString());
        Assert.Equal(CartStatus.Merged, (await CartRow(f, gid)).Status);

        await AssertConflict(await c.PostAsJsonAsync($"{Me}/merge", new { cartId = gid, token }), "cart_closed");
        await AssertConflict(await SetLine(g, url, vs[0], 1), "cart_closed");
        Assert.Equal(10_000, Qtys(await Ok(c.GetAsync(Me)))[vs[1]]); // a second merge added nothing
    }

    [Fact]
    public async Task Merge_WrongToken_404()
    {
        var v = await OneVariant(f);
        var (c, _) = await NewCustomer(f);
        var (gid, token, url) = await NewCart(f);
        await Ok(SetLine(Guest(f, token), url, v, 1));
        var (_, other, _) = await NewCart(f);
        var (b, _) = await NewCustomer(f);
        var bCart = (await Ok(b.GetAsync(Me))).GetProperty("id").GetGuid();

        await Expect(await c.PostAsJsonAsync($"{Me}/merge", new { cartId = gid, token = other }), HttpStatusCode.NotFound);
        await Expect(await c.PostAsJsonAsync($"{Me}/merge", new { cartId = gid, token = "" }), HttpStatusCode.NotFound);
        await Expect(await c.PostAsJsonAsync($"{Me}/merge", new { cartId = Guid.NewGuid(), token }), HttpStatusCode.NotFound);
        await Expect(await c.PostAsJsonAsync($"{Me}/merge", new { cartId = bCart, token }), HttpStatusCode.NotFound); // a customer's cart
        await Expect(await c.PostAsJsonAsync($"{Me}/merge", new { token }), HttpStatusCode.BadRequest);
        Assert.Equal(CartStatus.Active, (await CartRow(f, gid)).Status);
        Assert.Empty((await Ok(c.GetAsync(Me))).GetProperty("lines").EnumerateArray());
    }
}
