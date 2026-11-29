using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Ecom.Api.Features.Catalog;
using static Ecom.Api.Tests.CatalogHelpers;
using static Ecom.Api.Tests.ProductHelpers;

namespace Ecom.Api.Tests;

[Collection("api")]
public class CollectionTests(ApiFactory f)
{
    private Task<HttpClient> Owner() => f.ClientAs("owner@demo.local");

    private static async Task<Guid> NewProduct(HttpClient o) =>
        (await Create(o, Body(await NewType(o), await NewCategory(o)))).GetProperty("id").GetGuid();

    private static async Task<JsonElement> NewCollection(HttpClient o, string? name = null, string? slug = null)
    {
        var res = await o.PostAsJsonAsync("/admin/collections", new { name = name ?? Uniq("Coll"), slug });
        Assert.Equal(HttpStatusCode.Created, res.StatusCode);
        return await res.Json();
    }

    private static Guid[] ProductIds(JsonElement c) => c.GetProperty("products").EnumerateArray().Select(p => p.GetProperty("id").GetGuid()).ToArray();

    [Fact]
    public async Task CreateCollection_GeneratesSlug()
    {
        var o = await Owner();
        var name = Uniq("Summer Sale");
        var c = await NewCollection(o, name);
        Assert.Equal(CategoryEndpoints.Slugify(name), c.GetProperty("slug").GetString());
        Assert.True(c.GetProperty("isActive").GetBoolean());
        await AssertConflict(await o.PostAsJsonAsync("/admin/collections", new { name = "Other", slug = c.GetProperty("slug").GetString() }), "duplicate", "slug");
        Assert.Equal(HttpStatusCode.BadRequest, (await o.PostAsJsonAsync("/admin/collections", new { name = "  " })).StatusCode);
        var list = await (await o.GetAsync("/admin/collections")).Json();
        var row = list.EnumerateArray().First(x => x.GetProperty("id").GetGuid() == c.GetProperty("id").GetGuid());
        Assert.Equal(0, row.GetProperty("productCount").GetInt32());
    }

    [Fact]
    public async Task SetProducts_KeepsOrder()
    {
        var o = await Owner();
        var c = (await NewCollection(o)).GetProperty("id").GetGuid();
        var a = await NewProduct(o); var b = await NewProduct(o); var d = await NewProduct(o);
        var res = await o.PutAsJsonAsync($"/admin/collections/{c}/products", new { productIds = new[] { d, a, b } });
        Assert.Equal(HttpStatusCode.OK, res.StatusCode);
        Assert.Equal([d, a, b], ProductIds(await (await o.GetAsync($"/admin/collections/{c}")).Json()));
        await o.PutAsJsonAsync($"/admin/collections/{c}/products", new { productIds = new[] { b, d } });
        var got = await (await o.GetAsync($"/admin/collections/{c}")).Json();
        Assert.Equal([b, d], ProductIds(got));
        var list = await (await o.GetAsync("/admin/collections")).Json();
        Assert.Equal(2, list.EnumerateArray().First(x => x.GetProperty("id").GetGuid() == c).GetProperty("productCount").GetInt32());
    }

    [Fact]
    public async Task SetProducts_UnknownProduct_400()
    {
        var o = await Owner();
        var c = (await NewCollection(o)).GetProperty("id").GetGuid();
        var a = await NewProduct(o);
        Assert.Equal(HttpStatusCode.BadRequest, (await o.PutAsJsonAsync($"/admin/collections/{c}/products", new { productIds = new[] { a, Guid.NewGuid() } })).StatusCode);
        Assert.Empty(ProductIds(await (await o.GetAsync($"/admin/collections/{c}")).Json()));
    }

    [Fact]
    public async Task DeleteCollection_LeavesProducts()
    {
        var o = await Owner();
        var c = (await NewCollection(o)).GetProperty("id").GetGuid();
        var a = await NewProduct(o);
        await o.PutAsJsonAsync($"/admin/collections/{c}/products", new { productIds = new[] { a } });
        Assert.Equal(HttpStatusCode.NoContent, (await o.DeleteAsync($"/admin/collections/{c}")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await o.GetAsync($"/admin/collections/{c}")).StatusCode);
        var p = await (await o.GetAsync($"/admin/products/{a}")).Json();
        Assert.Empty(p.GetProperty("collectionIds").EnumerateArray());
    }

    [Fact]
    public async Task ProductPut_CollectionIds_AddsAndRemoves()
    {
        var o = await Owner();
        var type = await NewType(o); var cat = await NewCategory(o);
        var p = await Create(o, Body(type, cat));
        var id = p.GetProperty("id").GetGuid();
        Assert.Empty(p.GetProperty("collectionIds").EnumerateArray());
        var c1 = (await NewCollection(o)).GetProperty("id").GetGuid();
        var c2 = (await NewCollection(o)).GetProperty("id").GetGuid();
        var other = await NewProduct(o);
        await o.PutAsJsonAsync($"/admin/collections/{c1}/products", new { productIds = new[] { other } });

        object Put(Guid[] ids) => new
        {
            productTypeId = type, categoryId = cat, name = p.GetProperty("name").GetString(), slug = p.GetProperty("slug").GetString(), status = "Active",
            attributes = new { }, images = Array.Empty<string>(), hsnCode = "2106", gstRate = 18m, collectionIds = ids,
            variants = p.GetProperty("variants").EnumerateArray().Select(v => new
            {
                id = v.GetProperty("id").GetGuid(), sku = v.GetProperty("sku").GetString(), name = "Default", options = new { Size = "M" },
                price = 100m, stock = 10, version = v.GetProperty("version").GetUInt32(),
            }).ToArray(),
        };

        var res = await o.PutAsJsonAsync($"/admin/products/{id}", Put([c1, c2]));
        Assert.Equal(HttpStatusCode.OK, res.StatusCode);
        Assert.Equal(2, (await res.Json()).GetProperty("collectionIds").GetArrayLength());
        Assert.Equal([other, id], ProductIds(await (await o.GetAsync($"/admin/collections/{c1}")).Json())); // appended to the end

        res = await o.PutAsJsonAsync($"/admin/products/{id}", Put([c2]));
        var body = await res.Json();
        Assert.Equal([c2], body.GetProperty("collectionIds").EnumerateArray().Select(x => x.GetGuid()).ToArray());
        Assert.Equal([other], ProductIds(await (await o.GetAsync($"/admin/collections/{c1}")).Json()));
        Assert.Equal(HttpStatusCode.BadRequest, (await o.PutAsJsonAsync($"/admin/products/{id}", Put([Guid.NewGuid()]))).StatusCode);
    }

    [Fact]
    public async Task Staff_CannotManageCollections_403()
    {
        var o = await Owner();
        var c = (await NewCollection(o)).GetProperty("id").GetGuid();
        var viewer = await UserWith(f, "products.view");
        Assert.Equal(HttpStatusCode.OK, (await viewer.GetAsync("/admin/collections")).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await viewer.GetAsync($"/admin/collections/{c}")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await viewer.PostAsJsonAsync("/admin/collections", new { name = "X" })).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await viewer.PutAsJsonAsync($"/admin/collections/{c}", new { name = "X" })).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await viewer.PutAsJsonAsync($"/admin/collections/{c}/products", new { productIds = Array.Empty<Guid>() })).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await viewer.DeleteAsync($"/admin/collections/{c}")).StatusCode);
        var none = await UserWith(f, "orders.view");
        Assert.Equal(HttpStatusCode.Forbidden, (await none.GetAsync("/admin/collections")).StatusCode);
        var manager = await UserWith(f, "products.manage"); // manage includes view
        Assert.Equal(HttpStatusCode.OK, (await manager.GetAsync("/admin/collections")).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await f.Anonymous().GetAsync("/admin/collections")).StatusCode);
    }
}
