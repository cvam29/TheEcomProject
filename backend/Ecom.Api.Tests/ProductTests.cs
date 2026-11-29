using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using static Ecom.Api.Tests.CatalogHelpers;
using static Ecom.Api.Tests.ProductHelpers;

namespace Ecom.Api.Tests;

[Collection("api")]
public class ProductTests(ApiFactory f)
{
    private Task<HttpClient> Owner() => f.ClientAs("owner@demo.local");

    private static object[] SelectAttr() =>
    [
        new { key = "goal", label = "Goal", kind = "Select", options = new[] { "Muscle", "Energy" }, isFilterable = true },
        new { key = "servings", label = "Servings", kind = "Number", isFilterable = false },
    ];

    private static IEnumerable<string> ErrorFields(JsonElement problem) => problem.GetProperty("errors").EnumerateObject().Select(e => e.Name);

    [Fact]
    public async Task CreateProduct_WithTwoVariants_201()
    {
        var o = await Owner();
        var type = await NewType(o, SelectAttr());
        var cat = await NewCategory(o);
        var res = await o.PostAsJsonAsync("/admin/products", Body(type, cat, [Variant("A1"), Variant("A2", price: 19.999m)],
            attributes: new { goal = "Muscle", servings = 30 }));
        Assert.Equal(HttpStatusCode.Created, res.StatusCode);
        var p = await res.Json();
        Assert.Equal(2, p.GetProperty("variants").GetArrayLength());
        Assert.Equal(20.00m, p.GetProperty("variants")[1].GetProperty("price").GetDecimal());
        Assert.Equal("InStock", p.GetProperty("variants")[0].GetProperty("availability").GetString());
        Assert.True(p.GetProperty("variants")[0].GetProperty("version").GetUInt32() > 0);
        var got = await (await o.GetAsync($"/admin/products/{p.GetProperty("id").GetGuid()}")).Json();
        Assert.Equal("Muscle", got.GetProperty("attributes").GetProperty("goal").GetString());
        Assert.Equal("Active", got.GetProperty("status").GetString());
    }

    [Fact]
    public async Task CreateProduct_NoVariants_400()
    {
        var o = await Owner();
        var res = await o.PostAsJsonAsync("/admin/products", Body(await NewType(o), await NewCategory(o), variants: []));
        Assert.Equal(HttpStatusCode.BadRequest, res.StatusCode);
    }

    [Fact]
    public async Task CreateProduct_DuplicateSku_409_duplicate()
    {
        var o = await Owner();
        var type = await NewType(o); var cat = await NewCategory(o);
        var sku = Uniq("DUP");
        await Create(o, Body(type, cat, [Variant(sku)]));
        await AssertConflict(await o.PostAsJsonAsync("/admin/products", Body(type, cat, [Variant(sku)])), "duplicate", "sku");
    }

    [Fact]
    public async Task CreateProduct_AttributeNotInType_400()
    {
        var o = await Owner();
        var res = await o.PostAsJsonAsync("/admin/products", Body(await NewType(o, SelectAttr()), await NewCategory(o), attributes: new { nope = 1 }));
        Assert.Equal(HttpStatusCode.BadRequest, res.StatusCode);
        Assert.Contains("attributes", ErrorFields(await res.Json()));
    }

    [Fact]
    public async Task CreateProduct_SelectValueNotInOptions_400()
    {
        var o = await Owner();
        var res = await o.PostAsJsonAsync("/admin/products", Body(await NewType(o, SelectAttr()), await NewCategory(o), attributes: new { goal = "Sleep" }));
        Assert.Equal(HttpStatusCode.BadRequest, res.StatusCode);
    }

    [Fact]
    public async Task CreateProduct_GstStore_MissingHsn_400()
    {
        var o = await Owner();
        var res = await o.PostAsJsonAsync("/admin/products", Body(await NewType(o), await NewCategory(o), hsn: null));
        Assert.Equal(HttpStatusCode.BadRequest, res.StatusCode);
        Assert.Contains("hsnCode", ErrorFields(await res.Json()));
        Assert.Equal(HttpStatusCode.BadRequest, (await o.PostAsJsonAsync("/admin/products", Body(await NewType(o), await NewCategory(o), hsn: "21"))).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await o.PostAsJsonAsync("/admin/products", Body(await NewType(o), await NewCategory(o), gst: null))).StatusCode);
    }

    [Fact]
    public async Task CreateProduct_GstRateNotAllowed_400()
    {
        var o = await Owner();
        var res = await o.PostAsJsonAsync("/admin/products", Body(await NewType(o), await NewCategory(o), gst: 12m));
        Assert.Equal(HttpStatusCode.BadRequest, res.StatusCode);
        Assert.Contains("gstRate", ErrorFields(await res.Json()));
    }

    [Fact]
    public async Task CreateProduct_NoGstinStore_HsnOptional_201()
    {
        await using var v = f.Variant(new Dictionary<string, string?> { ["Store:Gstin"] = "" });
        var o = await v.ClientAs("owner@demo.local");
        var p = await Create(o, Body(await NewType(o), await NewCategory(o), hsn: null, gst: null));
        Assert.Equal(0m, p.GetProperty("gstRate").GetDecimal());
        Assert.Equal(JsonValueKind.Null, p.GetProperty("hsnCode").ValueKind);
    }

    [Fact]
    public async Task Description_IsSanitised()
    {
        var o = await Owner();
        var p = await Create(o, Body(await NewType(o), await NewCategory(o),
            description: "<p onclick=\"x()\"><strong>Hi</strong><script>alert(1)</script><img src=x> <a href=\"javascript:alert(1)\">l</a></p>"));
        var d = (await (await o.GetAsync($"/admin/products/{p.GetProperty("id").GetGuid()}")).Json()).GetProperty("description").GetString()!;
        Assert.Contains("<strong>Hi</strong>", d);
        foreach (var bad in new[] { "script", "onclick", "<img", "javascript:", "alert" }) Assert.DoesNotContain(bad, d);
    }

    [Fact]
    public async Task UpdateProduct_SetsStockDirectly()
    {
        var o = await Owner();
        var type = await NewType(o); var cat = await NewCategory(o);
        var p = await Create(o, Body(type, cat, [Variant(stock: 10)]));
        var v = p.GetProperty("variants")[0];
        var res = await o.PutAsJsonAsync($"/admin/products/{p.GetProperty("id").GetGuid()}",
            Body(type, cat, [Variant(v.GetProperty("sku").GetString(), 3, v.GetProperty("id").GetGuid(), v.GetProperty("version").GetUInt32())]));
        Assert.Equal(HttpStatusCode.OK, res.StatusCode);
        var nv = (await res.Json()).GetProperty("variants")[0];
        Assert.Equal(3, nv.GetProperty("stock").GetInt32());
        Assert.Equal("Low", nv.GetProperty("availability").GetString());
        Assert.Equal(v.GetProperty("id").GetGuid(), nv.GetProperty("id").GetGuid());
    }

    [Fact]
    public async Task UpdateProduct_StaleVariantVersion_409_concurrency()
    {
        var o = await Owner();
        var type = await NewType(o); var cat = await NewCategory(o);
        var p = await Create(o, Body(type, cat, [Variant(stock: 10)]));
        var id = p.GetProperty("id").GetGuid();
        var v = p.GetProperty("variants")[0];
        object Put(int stock, uint ver) => Body(type, cat, [Variant(v.GetProperty("sku").GetString(), stock, v.GetProperty("id").GetGuid(), ver)]);
        var ver0 = v.GetProperty("version").GetUInt32();
        Assert.Equal(HttpStatusCode.OK, (await o.PutAsJsonAsync($"/admin/products/{id}", Put(7, ver0))).StatusCode);
        await AssertConflict(await o.PutAsJsonAsync($"/admin/products/{id}", Put(1, ver0)), "concurrency");
        var now = (await (await o.GetAsync($"/admin/products/{id}")).Json()).GetProperty("variants")[0];
        Assert.Equal(7, now.GetProperty("stock").GetInt32());
    }

    [Fact]
    public async Task UpdateProduct_ExistingVariantWithoutVersion_400()
    {
        var o = await Owner();
        var type = await NewType(o); var cat = await NewCategory(o);
        var p = await Create(o, Body(type, cat));
        var v = p.GetProperty("variants")[0];
        var res = await o.PutAsJsonAsync($"/admin/products/{p.GetProperty("id").GetGuid()}",
            Body(type, cat, [Variant(v.GetProperty("sku").GetString(), 1, v.GetProperty("id").GetGuid(), null)]));
        Assert.Equal(HttpStatusCode.BadRequest, res.StatusCode);
    }

    [Fact]
    public async Task UpdateProduct_RemovesOmittedVariant()
    {
        var o = await Owner();
        var type = await NewType(o); var cat = await NewCategory(o);
        var (k1, k2, k3) = (Uniq("K1"), Uniq("K2"), Uniq("K3"));
        var p = await Create(o, Body(type, cat, [Variant(k1), Variant(k2)]));
        var keep = p.GetProperty("variants")[0];
        var res = await o.PutAsJsonAsync($"/admin/products/{p.GetProperty("id").GetGuid()}",
            Body(type, cat, [Variant(k1, 10, keep.GetProperty("id").GetGuid(), keep.GetProperty("version").GetUInt32()), Variant(k3)]));
        Assert.Equal(HttpStatusCode.OK, res.StatusCode);
        var skus = (await res.Json()).GetProperty("variants").EnumerateArray().Select(x => x.GetProperty("sku").GetString()).ToList();
        Assert.Equal([k1, k3], skus);
        // the removed SKU is free again
        Assert.Equal(HttpStatusCode.Created, (await o.PostAsJsonAsync("/admin/products", Body(type, cat, [Variant(k2)]))).StatusCode);
    }

    [Fact]
    public async Task ChangeType_DropsUnknownAttributes_AndReportsThem()
    {
        var o = await Owner();
        var typeA = await NewType(o, SelectAttr());
        var typeB = await NewType(o, new { key = "servings", label = "Servings", kind = "Number", isFilterable = false });
        var cat = await NewCategory(o);
        var p = await Create(o, Body(typeA, cat, attributes: new { goal = "Energy", servings = 12 }));
        var v = p.GetProperty("variants")[0];
        var res = await o.PutAsJsonAsync($"/admin/products/{p.GetProperty("id").GetGuid()}",
            Body(typeB, cat, [Variant(v.GetProperty("sku").GetString(), 10, v.GetProperty("id").GetGuid(), v.GetProperty("version").GetUInt32())],
                attributes: new { goal = "Energy", servings = 12 }));
        Assert.Equal(HttpStatusCode.OK, res.StatusCode);
        var body = await res.Json();
        Assert.Equal(["goal"], body.GetProperty("droppedAttributes").EnumerateArray().Select(x => x.GetString()!).ToArray());
        Assert.False(body.GetProperty("attributes").TryGetProperty("goal", out _));
        Assert.Equal(12, body.GetProperty("attributes").GetProperty("servings").GetInt32());
        Assert.Equal(typeB, body.GetProperty("productTypeId").GetGuid());
    }

    [Fact]
    public async Task DeleteType_InUse_409()
    {
        var o = await Owner();
        var type = await NewType(o);
        var p = await Create(o, Body(type, await NewCategory(o)));
        await AssertConflict(await o.DeleteAsync($"/admin/product-types/{type}"), "in_use");
        Assert.Equal(HttpStatusCode.NoContent, (await o.DeleteAsync($"/admin/products/{p.GetProperty("id").GetGuid()}")).StatusCode);
        Assert.Equal(HttpStatusCode.NoContent, (await o.DeleteAsync($"/admin/product-types/{type}")).StatusCode);
    }

    [Fact]
    public async Task DeleteCategory_WithProducts_409()
    {
        var o = await Owner();
        var cat = await NewCategory(o);
        await Create(o, Body(await NewType(o), cat));
        await AssertConflict(await o.DeleteAsync($"/admin/categories/{cat}"), "in_use");
    }

    [Fact]
    public async Task ProductTypeList_ShowsProductCount()
    {
        var o = await Owner();
        var type = await NewType(o);
        await Create(o, Body(type, await NewCategory(o)));
        var list = await o.GetFromJsonAsync<JsonElement>("/admin/product-types");
        Assert.Equal(1, list.EnumerateArray().Single(t => t.GetProperty("id").GetGuid() == type).GetProperty("productCount").GetInt32());
    }

    [Fact]
    public async Task BulkArchive_SetsStatus()
    {
        var o = await Owner();
        var type = await NewType(o); var cat = await NewCategory(o);
        var a = (await Create(o, Body(type, cat))).GetProperty("id").GetGuid();
        var b = (await Create(o, Body(type, cat))).GetProperty("id").GetGuid();
        var res = await o.PostAsJsonAsync("/admin/products/bulk-status", new { ids = new[] { a, b }, status = "Archived" });
        Assert.Equal(HttpStatusCode.OK, res.StatusCode);
        Assert.Equal(2, (await res.Json()).GetProperty("updated").GetInt32());
        Assert.Equal("Archived", (await (await o.GetAsync($"/admin/products/{a}")).Json()).GetProperty("status").GetString());
    }

    [Fact]
    public async Task List_FiltersAndPages()
    {
        var o = await Owner();
        var type = await NewType(o); var cat = await NewCategory(o);
        var name = Uniq("Findme");
        await Create(o, Body(type, cat, name: name + " one"));
        await Create(o, Body(type, cat, name: name + " two", status: "Draft"));
        var all = await o.GetFromJsonAsync<JsonElement>($"/admin/products?categoryId={cat}&pageSize=1&page=2");
        Assert.Equal(2, all.GetProperty("total").GetInt32());
        Assert.Equal(1, all.GetProperty("items").GetArrayLength());
        Assert.Equal(2, all.GetProperty("page").GetInt32());
        var drafts = await o.GetFromJsonAsync<JsonElement>($"/admin/products?q={name}&status=Draft");
        Assert.Equal(1, drafts.GetProperty("total").GetInt32());
        var item = drafts.GetProperty("items")[0];
        Assert.Equal(1, item.GetProperty("variantCount").GetInt32());
        Assert.Equal(10, item.GetProperty("totalStock").GetInt32());
        Assert.Equal(1, (await o.GetFromJsonAsync<JsonElement>($"/admin/products?productTypeId={type}&q=ONE")).GetProperty("total").GetInt32());
    }

    [Fact]
    public async Task Staff_CannotCreateProduct_403()
    {
        var staff = await f.ClientAs("staff@demo.local");
        Assert.Equal(HttpStatusCode.Forbidden, (await staff.PostAsJsonAsync("/admin/products", new { })).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await staff.GetAsync("/admin/products")).StatusCode); // products.view
        Assert.Equal(HttpStatusCode.Unauthorized, (await f.Anonymous().GetAsync("/admin/products")).StatusCode);
    }

    [Fact]
    public async Task AttributePut_ChangingKeyOrKind_InUse_409_ButLabelEditable()
    {
        var o = await Owner();
        var type = await NewType(o, new { key = "servings", label = "Servings", kind = "Number", isFilterable = false });
        var detail = await o.GetFromJsonAsync<JsonElement>($"/admin/product-types/{type}");
        var attr = detail.GetProperty("attributes")[0].GetProperty("id").GetGuid();
        var url = $"/admin/product-types/{type}/attributes/{attr}";
        // unused: key may change
        Assert.Equal(HttpStatusCode.OK, (await o.PutAsJsonAsync(url, new { key = "serves", label = "Serves", kind = "Number", isFilterable = false })).StatusCode);
        await Create(o, Body(type, await NewCategory(o), attributes: new { serves = 4 }));
        await AssertConflict(await o.PutAsJsonAsync(url, new { key = "renamed", label = "Serves", kind = "Number", isFilterable = false }), "in_use");
        await AssertConflict(await o.PutAsJsonAsync(url, new { key = "serves", label = "Serves", kind = "Text", isFilterable = false }), "in_use");
        Assert.Equal(HttpStatusCode.OK, (await o.PutAsJsonAsync(url, new { key = "serves", label = "Servings!", kind = "Number", isFilterable = true })).StatusCode);
    }

    [Fact]
    public async Task CategoryReorder_DifferentParents_400()
    {
        var o = await Owner();
        var parent = await NewCategory(o);
        var child = await NewCategory(o, parent);
        var root = await NewCategory(o);
        Assert.Equal(HttpStatusCode.BadRequest, (await o.PostAsJsonAsync("/admin/categories/reorder", new { ids = new[] { child, root } })).StatusCode);
        var sibling = await NewCategory(o, parent);
        Assert.Equal(HttpStatusCode.NoContent, (await o.PostAsJsonAsync("/admin/categories/reorder", new { ids = new[] { sibling, child } })).StatusCode);
    }

    [Fact]
    public async Task VariantErrors_ArePerRow()
    {
        var o = await Owner();
        var res = await o.PostAsJsonAsync("/admin/products", Body(await NewType(o), await NewCategory(o),
            [Variant(price: 5m), Variant(price: -1m), Variant(stock: -3, price: 1m)]));
        Assert.Equal(HttpStatusCode.BadRequest, res.StatusCode);
        var fields = ErrorFields(await res.Json()).ToList();
        Assert.Contains("variants[1].price", fields);
        Assert.Contains("variants[2].stock", fields);
        Assert.DoesNotContain("variants[0].price", fields);
    }

    [Fact]
    public async Task DuplicateSkuInRequest_ReportsTheLaterRow()
    {
        var o = await Owner();
        var res = await o.PostAsJsonAsync("/admin/products", Body(await NewType(o), await NewCategory(o), [Variant("SAME-1"), Variant("SAME-1")]));
        Assert.Equal(HttpStatusCode.BadRequest, res.StatusCode);
        Assert.Contains("variants[1].sku", ErrorFields(await res.Json()));
    }

    [Fact]
    public async Task CompareAtPrice_Overflow_400_NotA500()
    {
        var o = await Owner();
        var v = new { sku = Uniq("CMP"), name = "x", options = new { }, price = 10m, compareAtPrice = 99999999999999m, stock = 1 };
        var res = await o.PostAsJsonAsync("/admin/products", Body(await NewType(o), await NewCategory(o), [v]));
        Assert.Equal(HttpStatusCode.BadRequest, res.StatusCode);
        Assert.Contains("variants[0].compareAtPrice", ErrorFields(await res.Json()));
    }

    [Fact]
    public async Task UpdateProduct_DeleteAndReAddSameSku_InOneRequest_200()
    {
        var o = await Owner();
        var type = await NewType(o); var cat = await NewCategory(o);
        var sku = Uniq("RE");
        var p = await Create(o, Body(type, cat, [Variant(sku), Variant()]));
        var keep = p.GetProperty("variants")[1];
        var res = await o.PutAsJsonAsync($"/admin/products/{p.GetProperty("id").GetGuid()}",
            Body(type, cat, [Variant(keep.GetProperty("sku").GetString(), 10, keep.GetProperty("id").GetGuid(), keep.GetProperty("version").GetUInt32()), Variant(sku, 4)]));
        Assert.Equal(HttpStatusCode.OK, res.StatusCode);
        var variants = (await res.Json()).GetProperty("variants").EnumerateArray().ToList();
        Assert.Equal(4, variants.Single(x => x.GetProperty("sku").GetString() == sku).GetProperty("stock").GetInt32());
        Assert.NotEqual(p.GetProperty("variants")[0].GetProperty("id").GetGuid(), variants.Single(x => x.GetProperty("sku").GetString() == sku).GetProperty("id").GetGuid());
    }

    [Fact]
    public async Task BulkStatus_MissingStatus_400()
    {
        var o = await Owner();
        Assert.Equal(HttpStatusCode.BadRequest, (await o.PostAsJsonAsync("/admin/products/bulk-status", new { ids = new[] { Guid.NewGuid() } })).StatusCode);
    }

    [Fact]
    public async Task TaxGstRates_ConfigArray_ReplacesDefaults()
    {
        await using var v = f.Variant(new Dictionary<string, string?> { ["Tax:GstRates:0"] = "0", ["Tax:GstRates:1"] = "12" });
        var o = await v.ClientAs("owner@demo.local");
        Assert.Equal(HttpStatusCode.Created, (await o.PostAsJsonAsync("/admin/products", Body(await NewType(o), await NewCategory(o), gst: 12m))).StatusCode);
        var res = await o.PostAsJsonAsync("/admin/products", Body(await NewType(o), await NewCategory(o), gst: 18m)); // a default rate, not in the configured list
        Assert.Equal(HttpStatusCode.BadRequest, res.StatusCode);
        Assert.Contains("gstRate", ErrorFields(await res.Json()));
    }

    [Fact]
    public async Task ConcurrentSavesWithSameVersion_ExactlyOneWins()
    {
        var o = await Owner();
        var type = await NewType(o); var cat = await NewCategory(o);
        var p = await Create(o, Body(type, cat, [Variant(stock: 10)]));
        var id = p.GetProperty("id").GetGuid();
        var v = p.GetProperty("variants")[0];
        var tasks = Enumerable.Range(1, 6).Select(n => o.PutAsJsonAsync($"/admin/products/{id}",
            Body(type, cat, [Variant(v.GetProperty("sku").GetString(), n, v.GetProperty("id").GetGuid(), v.GetProperty("version").GetUInt32())]))).ToArray();
        var results = await Task.WhenAll(tasks);
        Assert.Single(results, r => r.StatusCode == HttpStatusCode.OK);
        foreach (var r in results.Where(r => r.StatusCode != HttpStatusCode.OK)) await AssertConflict(r, "concurrency");
        var stock = (await (await o.GetAsync($"/admin/products/{id}")).Json()).GetProperty("variants")[0].GetProperty("stock").GetInt32();
        var winner = (await results.Single(r => r.StatusCode == HttpStatusCode.OK).Content.ReadFromJsonAsync<JsonElement>()).GetProperty("variants")[0];
        Assert.Equal(winner.GetProperty("stock").GetInt32(), stock);
    }
}
