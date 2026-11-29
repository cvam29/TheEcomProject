using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Ecom.Api.Data;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using static Ecom.Api.Tests.CatalogHelpers;
using static Ecom.Api.Tests.OrderHelpers;

namespace Ecom.Api.Tests;

internal static class OrderHelpers
{
    public static object Addr(string state = "29", string fullName = "Asha Rao") =>
        new { fullName, phone = "9876543210", line1 = "1 Test Street", line2 = "Near the park", city = "Bengaluru", stateCode = state, pincode = "560001" };

    public static object Line(Guid variantId, int qty = 1) => new { variantId, qty };

    /// <summary>An Active product with one variant per price (created through the admin API); returns the variant ids in order.</summary>
    public static async Task<Guid[]> Product(ApiFactory f, decimal[] prices, int stock = 10, decimal gst = 18m, string status = "Active", string? name = null)
    {
        var o = await f.ClientAs("owner@demo.local");
        var type = await ProductHelpers.NewType(o);
        var cat = await ProductHelpers.NewCategory(o);
        var variants = prices.Select(p => ProductHelpers.Variant(price: p, stock: stock)).ToArray();
        var p = await ProductHelpers.Create(o, ProductHelpers.Body(type, cat, variants, gst: gst, status: status, name: name));
        return p.GetProperty("variants").EnumerateArray().Select(v => v.GetProperty("id").GetGuid()).ToArray();
    }

    public static async Task<Guid> OneVariant(ApiFactory f, decimal price = 100m, int stock = 10, decimal gst = 18m, string status = "Active") =>
        (await Product(f, [price], stock, gst, status))[0];

    public static string GuestEmail() => $"g-{Guid.NewGuid():N}@example.com";

    public static object Body(object[] lines, string? email = null, string state = "29", string paymentMethod = "COD",
        string? discountCode = null, string? buyerGstin = null) =>
        new { lines, email = email ?? GuestEmail(), address = Addr(state), paymentMethod, discountCode, buyerGstin };

    public static async Task<JsonElement> Place(HttpClient c, object body)
    {
        var res = await c.PostAsJsonAsync("/store/orders", body);
        Assert.Equal(HttpStatusCode.Created, res.StatusCode);
        return await res.Json();
    }

    public static async Task<string> NewDiscount(ApiFactory f, string type = "Fixed", decimal value = 200m, int? maxUses = null)
    {
        var code = ("D" + Guid.NewGuid().ToString("N"))[..12].ToUpperInvariant();
        var res = await (await f.ClientAs("owner@demo.local")).PostAsJsonAsync("/admin/discounts", new { code, type, value, maxUses });
        Assert.Equal(HttpStatusCode.Created, res.StatusCode);
        return code;
    }

    public static async Task<T> Db<T>(ApiFactory f, Func<AppDbContext, Task<T>> q)
    {
        using var scope = f.Services.CreateScope();
        return await q(scope.ServiceProvider.GetRequiredService<AppDbContext>());
    }

    public static Task<int> Stock(ApiFactory f, Guid variantId) =>
        Db(f, db => db.ProductVariants.AsNoTracking().Where(v => v.Id == variantId).Select(v => v.Stock).SingleAsync());

    public static Task<Order> OrderRow(ApiFactory f, string number) =>
        Db(f, db => db.Orders.AsNoTracking().Include(o => o.Lines).SingleAsync(o => o.Number == number));

    public static Task<int> UsedCount(ApiFactory f, string code) =>
        Db(f, db => db.Discounts.AsNoTracking().Where(d => d.Code == code).Select(d => d.UsedCount).SingleAsync());

    /// <summary>A freshly registered customer (not staff), logged in.</summary>
    public static async Task<(HttpClient Client, string Email)> NewCustomer(ApiFactory f)
    {
        var email = $"c-{Guid.NewGuid():N}@example.com";
        var res = await f.Anonymous().PostAsJsonAsync("/auth/register", new { email, password = ApiFactory.DemoPassword });
        Assert.True(res.IsSuccessStatusCode, await res.Content.ReadAsStringAsync());
        return (await f.ClientAs(email), email);
    }
}

[Collection("api")]
public class CheckoutTests(ApiFactory f)
{
    private static async Task<JsonElement> Quote(HttpClient c, object body)
    {
        var res = await c.PostAsJsonAsync("/store/checkout/quote", body);
        Assert.Equal(HttpStatusCode.OK, res.StatusCode);
        return await res.Json();
    }

    private static string[] Codes(JsonElement q) => q.GetProperty("errors").EnumerateArray().Select(e => e.GetProperty("code").GetString()!).ToArray();

    [Fact]
    public async Task Quote_PricesFromServer()
    {
        var v = await OneVariant(f, price: 2499m);
        // a client-sent price is ignored
        var q = await Quote(f.Anonymous(), new { lines = new[] { new { variantId = v, qty = 2, unitPrice = 1m, price = 1m } } });
        var line = q.GetProperty("lines")[0];
        Assert.Equal(v, line.GetProperty("variantId").GetGuid());
        Assert.Equal(2499m, line.GetProperty("unitPrice").GetDecimal());
        Assert.Equal(2, line.GetProperty("qty").GetInt32());
        Assert.Equal(4998m, line.GetProperty("lineTotal").GetDecimal());
        Assert.Equal(4998m, q.GetProperty("subtotal").GetDecimal());
        Assert.Equal(0m, q.GetProperty("discountTotal").GetDecimal());
        Assert.Equal(0m, q.GetProperty("shippingTotal").GetDecimal());
        Assert.Equal(4998m, q.GetProperty("total").GetDecimal());
        Assert.Equal(JsonValueKind.Null, q.GetProperty("tax").ValueKind);
        Assert.Empty(Codes(q));
    }

    [Fact]
    public async Task Quote_InsufficientStock_LineError()
    {
        var few = await OneVariant(f, stock: 2);
        var none = await OneVariant(f, stock: 0);
        var ok = await OneVariant(f, price: 50m);
        var q = await Quote(f.Anonymous(), new { lines = new[] { Line(few, 3), Line(none, 1), Line(ok, 1), Line(Guid.NewGuid(), 1) } });
        var errors = q.GetProperty("errors").EnumerateArray().ToDictionary(e => e.GetProperty("variantId").GetGuid(), e => e.GetProperty("code").GetString());
        Assert.Equal("insufficient_stock", errors[few]);
        Assert.Equal("out_of_stock", errors[none]);
        Assert.Equal(3, errors.Count);
        Assert.Contains("not_found", errors.Values);
        Assert.Single(q.GetProperty("lines").EnumerateArray()); // only the sellable line is priced
        Assert.Equal(50m, q.GetProperty("subtotal").GetDecimal());
    }

    [Fact]
    public async Task Quote_ArchivedProduct_LineError_inactive()
    {
        var archived = await OneVariant(f, status: "Archived");
        var draft = await OneVariant(f, status: "Draft");
        var q = await Quote(f.Anonymous(), new { lines = new[] { Line(archived), Line(draft) } });
        Assert.Equal(["inactive", "inactive"], Codes(q));
        Assert.Equal(0m, q.GetProperty("total").GetDecimal());
    }

    [Fact]
    public async Task Quote_FreeShippingThreshold()
    {
        await using var v = f.Variant(new Dictionary<string, string?> { ["Store:FlatShipping"] = "50", ["Store:FreeShippingOver"] = "1000" });
        var c = v.Anonymous();
        var cheap = await OneVariant(f, price: 999m);
        var dear = await OneVariant(f, price: 1000m);

        var under = await Quote(c, new { lines = new[] { Line(cheap) } });
        Assert.Equal(50m, under.GetProperty("shippingTotal").GetDecimal());
        Assert.Equal(1049m, under.GetProperty("total").GetDecimal());

        var at = await Quote(c, new { lines = new[] { Line(dear) } });
        Assert.Equal(0m, at.GetProperty("shippingTotal").GetDecimal());
        Assert.Equal(1000m, at.GetProperty("total").GetDecimal());

        // the threshold is on the discounted subtotal
        var code = await NewDiscount(f, value: 1m);
        var discounted = await Quote(c, new { lines = new[] { Line(dear) }, discountCode = code });
        Assert.Equal(50m, discounted.GetProperty("shippingTotal").GetDecimal());
        Assert.Equal(1049m, discounted.GetProperty("total").GetDecimal());

        // FreeShippingOver = 0 disables free shipping
        await using var never = f.Variant(new Dictionary<string, string?> { ["Store:FlatShipping"] = "50", ["Store:FreeShippingOver"] = "0" });
        Assert.Equal(50m, (await Quote(never.Anonymous(), new { lines = new[] { Line(dear) } })).GetProperty("shippingTotal").GetDecimal());
    }

    [Fact]
    public async Task Quote_InvalidDiscount_ReportsError_NoAmount()
    {
        var v = await OneVariant(f, price: 500m);
        var q = await Quote(f.Anonymous(), new { lines = new[] { Line(v) }, discountCode = "NOSUCHCODE1" });
        Assert.Equal("not_found", q.GetProperty("discountError").GetString());
        Assert.Equal(0m, q.GetProperty("discountTotal").GetDecimal());
        Assert.Equal(500m, q.GetProperty("total").GetDecimal());

        var used = await NewDiscount(f, value: 10m, maxUses: 1);
        await Db(f, db => db.Discounts.Where(d => d.Code == used).ExecuteUpdateAsync(s => s.SetProperty(d => d.UsedCount, 1)));
        var q2 = await Quote(f.Anonymous(), new { lines = new[] { Line(v) }, discountCode = used });
        Assert.Equal("used_up", q2.GetProperty("discountError").GetString());
        Assert.Equal(0m, q2.GetProperty("discountTotal").GetDecimal());
    }

    [Fact]
    public async Task Quote_LowercaseDiscountCode_Applies()
    {
        var v = await OneVariant(f, price: 500m);
        var code = await NewDiscount(f, value: 100m);
        var q = await Quote(f.Anonymous(), new { lines = new[] { Line(v) }, discountCode = $"  {code.ToLowerInvariant()} " });
        Assert.Equal(JsonValueKind.Null, q.GetProperty("discountError").ValueKind);
        Assert.Equal(code, q.GetProperty("discountCode").GetString());
        Assert.Equal(100m, q.GetProperty("discountTotal").GetDecimal());
        Assert.Equal(400m, q.GetProperty("total").GetDecimal());
    }

    [Fact]
    public async Task Quote_WithStateCode_ReturnsTax()
    {
        var ids = await Product(f, [2499m, 899m]);
        var code = await NewDiscount(f, value: 200m);
        var lines = new[] { Line(ids[0]), Line(ids[1]) };

        var intra = await Quote(f.Anonymous(), new { lines, discountCode = code, stateCode = "29" });
        var tax = intra.GetProperty("tax");
        Assert.Equal(2710.16m, tax.GetProperty("taxableTotal").GetDecimal());
        Assert.Equal(243.92m, tax.GetProperty("cgstTotal").GetDecimal());
        Assert.Equal(243.92m, tax.GetProperty("sgstTotal").GetDecimal());
        Assert.Equal(0m, tax.GetProperty("igstTotal").GetDecimal());
        Assert.Equal(3198.00m, intra.GetProperty("total").GetDecimal());

        var inter = (await Quote(f.Anonymous(), new { lines, discountCode = code, stateCode = "27" })).GetProperty("tax");
        Assert.Equal(0m, inter.GetProperty("cgstTotal").GetDecimal());
        Assert.True(inter.GetProperty("igstTotal").GetDecimal() > 0);
        Assert.Equal(3198.00m, inter.GetProperty("taxableTotal").GetDecimal() + inter.GetProperty("igstTotal").GetDecimal());

        Assert.Equal(HttpStatusCode.BadRequest, (await f.Anonymous().PostAsJsonAsync("/store/checkout/quote", new { lines, stateCode = "99" })).StatusCode);
    }

    [Fact]
    public async Task Startup_GstinStateMismatch_Fails()
    {
        await using var bad = f.Variant(new Dictionary<string, string?> { ["Store:StateCode"] = "27" }); // GSTIN starts with 29
        var ex = Assert.ThrowsAny<Exception>(() => bad.CreateClient());
        Assert.Contains("Store:StateCode", ex.ToString());
    }

    [Theory]
    [InlineData("Store:Address")] // GST-registered with no supplier address
    [InlineData("Store:UpiId")] // UPI offered with no UPI ID
    public async Task Startup_MissingStoreSetting_Fails(string unset)
    {
        await using var bad = f.Variant(new Dictionary<string, string?> { [unset] = "" });
        var ex = Assert.ThrowsAny<Exception>(() => bad.CreateClient());
        Assert.Contains(unset, ex.ToString());
    }
}
