using System.Net.Http.Json;
using System.Text.Json;
using System.Text.Json.Nodes;
using Ecom.Api.Data;
using Microsoft.EntityFrameworkCore;
using static Ecom.Api.Tests.CartHelpers;
using static Ecom.Api.Tests.CatalogHelpers;
using static Ecom.Api.Tests.OrderHelpers;

namespace Ecom.Api.Tests;

/// <summary>SF0: the fields the storefront needs on the listing, cart lines and order lines.</summary>
[Collection("api")]
public class StorefrontFieldsTests(ApiFactory f)
{
    /// <summary>
    /// An Active product (admin API) whose variants carry <paramref name="options"/> (dictionaries keep their key case; the client
    /// camel-cases anonymous objects); returns the product id, slug and variant ids.
    /// </summary>
    private async Task<(Guid Id, string Slug, Guid[] Variants)> NewProduct(object[] options, string[]? images = null, string? name = null, decimal[]? prices = null)
    {
        var o = await f.ClientAs("owner@demo.local");
        var type = await ProductHelpers.NewType(o);
        var cat = await ProductHelpers.NewCategory(o);
        var p = await ProductHelpers.Create(o, new
        {
            productTypeId = type, categoryId = cat, name = name ?? Uniq("Product"), status = "Active", attributes = new { },
            images = images ?? Array.Empty<string>(), hsnCode = "2106", gstRate = 18m,
            variants = options.Select((opt, i) => new { sku = Uniq("SKU"), name = "V", options = opt, price = prices?[i] ?? 100m, stock = 10, trackInventory = true }).ToArray(),
        });
        return (p.GetProperty("id").GetGuid(), p.GetProperty("slug").GetString()!,
            p.GetProperty("variants").EnumerateArray().Select(v => v.GetProperty("id").GetGuid()).ToArray());
    }

    private static void AssertOptions(JsonElement options, params (string Key, string Value)[] expected)
    {
        Assert.Equal(JsonValueKind.Object, options.ValueKind);
        Assert.Equal(expected.ToDictionary(x => x.Key, x => x.Value),
            options.EnumerateObject().ToDictionary(p => p.Name, p => p.Value.GetString()!));
    }

    [Fact]
    public async Task StoreProducts_ListItem_HasVariantCount()
    {
        var name = Uniq("Twovar");
        await NewProduct([new { Size = "S" }, new { Size = "M" }], name: name);
        var list = await Ok(f.Anonymous().GetAsync($"/store/products?q={Uri.EscapeDataString(name)}"));
        var item = Assert.Single(list.GetProperty("items").EnumerateArray());
        Assert.Equal(2, item.GetProperty("variantCount").GetInt32());
    }

    [Fact]
    public async Task StoreProducts_ListItem_HasCheapestVariantOptions()
    {
        var name = Uniq("Cheapest");
        Dictionary<string, string> Opt(string size, string flavour) => new() { ["Size"] = size, ["Flavour"] = flavour };
        // the cheapest price, and on a tie the first variant in order
        await NewProduct([Opt("2 kg", "Mango"), Opt("1 kg", "Chocolate"), Opt("1 kg", "Vanilla")], name: name, prices: [200m, 100m, 100m]);
        var list = await Ok(f.Anonymous().GetAsync($"/store/products?q={Uri.EscapeDataString(name)}"));
        var item = Assert.Single(list.GetProperty("items").EnumerateArray());
        Assert.Equal(100m, item.GetProperty("priceFrom").GetDecimal());
        AssertOptions(item.GetProperty("options"), ("Size", "1 kg"), ("Flavour", "Chocolate"));
    }

    [Fact]
    public async Task Cart_Line_HasVariantOptions()
    {
        var (productId, _, variants) = await NewProduct([new Dictionary<string, string> { ["Size"] = "1 kg", ["Flavour"] = "Chocolate" }]);
        var (_, token, url) = await NewCart(f);
        var cart = await Ok(SetLine(Guest(f, token), url, variants[0], 1));
        AssertOptions(cart.GetProperty("lines")[0].GetProperty("options"), ("Size", "1 kg"), ("Flavour", "Chocolate"));

        // a line that can't be sold still names its variant (a not_found line can't be made through the API: the line cascades with its variant)
        await Db(f, db => db.Products.Where(p => p.Id == productId).ExecuteUpdateAsync(s => s.SetProperty(p => p.Status, ProductStatus.Draft)));
        var line = (await Ok(Guest(f, token).GetAsync(url))).GetProperty("lines")[0];
        Assert.Equal("inactive", line.GetProperty("error").GetString());
        AssertOptions(line.GetProperty("options"), ("Size", "1 kg"), ("Flavour", "Chocolate"));
    }

    [Fact]
    public async Task StoreOrder_Line_SnapshotsSlugImageOptions()
    {
        var (productId, slug, variants) = await NewProduct([new Dictionary<string, string> { ["Size"] = "1 kg", ["Flavour"] = "Chocolate" }],
            images: ["https://img.example/a.jpg", "https://img.example/b.jpg"]);
        var guest = await Place(f.Anonymous(), Body([Line(variants[0])]));
        var (customer, email) = await NewCustomer(f);
        var mine = await Place(customer, Body([Line(variants[0])], email));

        await Db(f, async db =>
        {
            var p = await db.Products.Include(x => x.Variants).SingleAsync(x => x.Id == productId);
            p.Name = "Renamed"; p.Slug = Uniq("moved").Replace(' ', '-').ToLowerInvariant(); p.Images = ["https://img.example/c.jpg"];
            p.Variants[0].Options = new JsonObject { ["Size"] = "2 kg", ["Flavour"] = "Mango" };
            return await db.SaveChangesAsync();
        });

        var lines = new[]
        {
            (await Ok(f.Anonymous().GetAsync($"/store/orders/{guest.GetProperty("number").GetString()}?token={guest.GetProperty("accessToken").GetString()}"))).GetProperty("lines")[0],
            (await Ok(customer.GetAsync($"/store/me/orders/{mine.GetProperty("number").GetString()}"))).GetProperty("lines")[0],
        };
        foreach (var l in lines)
        {
            Assert.Equal(slug, l.GetProperty("productSlug").GetString());
            Assert.Equal("https://img.example/a.jpg", l.GetProperty("image").GetString());
            AssertOptions(l.GetProperty("options"), ("Size", "1 kg"), ("Flavour", "Chocolate"));
        }
    }

    [Fact]
    public async Task StoreOrder_OldLine_WithoutSnapshot_ReturnsEmptyDefaults()
    {
        var (_, _, variants) = await NewProduct([new { Size = "M" }]);
        var placed = await Place(f.Anonymous(), Body([Line(variants[0])]));
        var number = placed.GetProperty("number").GetString()!;
        var orderId = (await OrderRow(f, number)).Id;
        var (lineId, variantId) = (Guid.CreateVersion7(), variants[0]);
        // only the columns a pre-SF0 row had: the migration's defaults fill the rest
        await Db(f, db => db.Database.ExecuteSqlAsync($"""
            INSERT INTO "OrderLines" ("Id", "OrderId", "VariantId", "ProductName", "VariantName", "Sku", "UnitPrice", "Quantity", "LineTotal",
                "LineDiscount", "HsnCode", "GstRate", "TaxableValue", "Cgst", "Sgst", "Igst")
            VALUES ({lineId}, {orderId}, {variantId}, 'Old', 'Old', 'OLD-1', 100, 1, 100, 0, '2106', 18, 84.75, 7.63, 7.62, 0)
            """));

        var order = await Ok(f.Anonymous().GetAsync($"/store/orders/{number}?token={placed.GetProperty("accessToken").GetString()}"));
        var old = order.GetProperty("lines").EnumerateArray().Last();
        Assert.Equal("Old", old.GetProperty("productName").GetString());
        Assert.Equal("", old.GetProperty("productSlug").GetString());
        Assert.Equal(JsonValueKind.Null, old.GetProperty("image").ValueKind);
        AssertOptions(old.GetProperty("options"));
    }
}
