using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using static Ecom.Api.Tests.CatalogHelpers;

namespace Ecom.Api.Tests;

[Collection("api")]
public class ProductTypeTests(ApiFactory f)
{
    private async Task<Guid> NewType(HttpClient c, string? name = null)
    {
        var res = await c.PostAsJsonAsync("/admin/product-types", new { name = name ?? Uniq("Type") });
        Assert.Equal(HttpStatusCode.Created, res.StatusCode);
        return (await res.Json()).GetProperty("id").GetGuid();
    }

    [Fact]
    public async Task CreateType_DuplicateName_CaseInsensitive_409_duplicate()
    {
        var c = await f.ClientAs("manager@demo.local");
        var name = Uniq("Widget");
        await NewType(c, name);
        await AssertConflict(await c.PostAsJsonAsync("/admin/product-types", new { name = name.ToUpperInvariant() }), "duplicate", "name");
    }

    [Fact]
    public async Task CreateAttribute_InvalidKey_400()
    {
        var c = await f.ClientAs("manager@demo.local");
        var id = await NewType(c);
        var res = await c.PostAsJsonAsync($"/admin/product-types/{id}/attributes", new { key = "Make Name", label = "Make", kind = "Text" });
        Assert.Equal(HttpStatusCode.BadRequest, res.StatusCode);
    }

    [Fact]
    public async Task SelectAttribute_RequiresOptions_400()
    {
        var c = await f.ClientAs("manager@demo.local");
        var id = await NewType(c);
        var url = $"/admin/product-types/{id}/attributes";
        Assert.Equal(HttpStatusCode.BadRequest, (await c.PostAsJsonAsync(url, new { key = "fuel", label = "Fuel", kind = "Select", options = Array.Empty<string>() })).StatusCode);
        Assert.Equal(HttpStatusCode.Created, (await c.PostAsJsonAsync(url, new { key = "fuel", label = "Fuel", kind = "Select", options = new[] { "Petrol" } })).StatusCode);
    }

    [Fact]
    public async Task AttributeKey_UniqueWithinType_409_ButAllowedAcrossTypes()
    {
        var c = await f.ClientAs("manager@demo.local");
        var a = await NewType(c);
        var b = await NewType(c);
        var body = new { key = "flavour", label = "Flavour", kind = "Text" };
        Assert.Equal(HttpStatusCode.Created, (await c.PostAsJsonAsync($"/admin/product-types/{a}/attributes", body)).StatusCode);
        await AssertConflict(await c.PostAsJsonAsync($"/admin/product-types/{a}/attributes", body), "duplicate", "key");
        Assert.Equal(HttpStatusCode.Created, (await c.PostAsJsonAsync($"/admin/product-types/{b}/attributes", body)).StatusCode);
    }

    [Fact]
    public async Task Attributes_ReorderUpdateDelete_AndDetail()
    {
        var c = await f.ClientAs("manager@demo.local");
        var id = await NewType(c);
        var ids = new List<Guid>();
        foreach (var k in new[] { "a", "b", "c" })
            ids.Add((await (await c.PostAsJsonAsync($"/admin/product-types/{id}/attributes", new { key = k, label = k, kind = "Number" })).Json()).GetProperty("id").GetGuid());

        Assert.Equal(HttpStatusCode.NoContent, (await c.PostAsJsonAsync($"/admin/product-types/{id}/attributes/reorder", new { ids = new[] { ids[2], ids[0], ids[1] } })).StatusCode);
        var put = await c.PutAsJsonAsync($"/admin/product-types/{id}/attributes/{ids[0]}", new { key = "a", label = "Alpha", kind = "Bool", isFilterable = true, isPublic = false });
        Assert.Equal(HttpStatusCode.OK, put.StatusCode);
        Assert.Equal(HttpStatusCode.NoContent, (await c.DeleteAsync($"/admin/product-types/{id}/attributes/{ids[1]}")).StatusCode);

        var detail = await c.GetFromJsonAsync<JsonElement>($"/admin/product-types/{id}");
        var attrs = detail.GetProperty("attributes").EnumerateArray().ToList();
        Assert.Equal(["c", "a"], attrs.Select(a => a.GetProperty("key").GetString()));
        Assert.False(attrs[1].GetProperty("isPublic").GetBoolean());

        var list = await c.GetFromJsonAsync<JsonElement>("/admin/product-types");
        var row = list.EnumerateArray().Single(t => t.GetProperty("id").GetGuid() == id);
        Assert.Equal(2, row.GetProperty("attributeCount").GetInt32());
        Assert.Equal(0, row.GetProperty("productCount").GetInt32());

        Assert.Equal(HttpStatusCode.NoContent, (await c.DeleteAsync($"/admin/product-types/{id}")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await c.GetAsync($"/admin/product-types/{id}")).StatusCode);
    }

    [Fact]
    public async Task Manager_CanManageTypes()
    {
        var c = await f.ClientAs("manager@demo.local");
        var id = await NewType(c);
        Assert.Equal(HttpStatusCode.OK, (await c.PutAsJsonAsync($"/admin/product-types/{id}", new { name = Uniq("Renamed") })).StatusCode);
    }

    [Fact]
    public async Task Staff_CannotManageTypes_403()
    {
        var c = await f.ClientAs("staff@demo.local");
        Assert.Equal(HttpStatusCode.Forbidden, (await c.PostAsJsonAsync("/admin/product-types", new { name = Uniq("Nope") })).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await c.DeleteAsync($"/admin/product-types/{Guid.NewGuid()}")).StatusCode);
    }

    [Fact]
    public async Task StaffWithProductsView_CanReadTypes()
    {
        var c = await UserWith(f, "products.view");
        Assert.Equal(HttpStatusCode.OK, (await c.GetAsync("/admin/product-types")).StatusCode);
    }

    [Fact]
    public async Task Types_RequireAuth() =>
        Assert.Equal(HttpStatusCode.Unauthorized, (await f.Anonymous().GetAsync("/admin/product-types")).StatusCode);
}
