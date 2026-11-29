using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using static Ecom.Api.Tests.CatalogHelpers;

namespace Ecom.Api.Tests;

[Collection("api")]
public class CategoryTests(ApiFactory f)
{
    private async Task<JsonElement> Create(HttpClient c, string name, Guid? parent = null, string? slug = null)
    {
        var res = await c.PostAsJsonAsync("/admin/categories", new { name, slug, parentId = parent });
        Assert.Equal(HttpStatusCode.Created, res.StatusCode);
        return await res.Json();
    }

    [Fact]
    public async Task CreateCategory_GeneratesSlug()
    {
        var c = await f.ClientAs("manager@demo.local");
        var name = Uniq("Whey Protein");
        var cat = await Create(c, name);
        Assert.Equal(name.ToLowerInvariant().Replace(' ', '-'), cat.GetProperty("slug").GetString());
    }

    [Fact]
    public async Task CreateCategory_DuplicateSlug_409_duplicate()
    {
        var c = await f.ClientAs("manager@demo.local");
        var name = Uniq("Dup");
        await Create(c, name);
        var res = await c.PostAsJsonAsync("/admin/categories", new { name });
        await AssertConflict(res, "duplicate", "slug");
    }

    [Fact]
    public async Task ChildCategory_ParentMustExist_400()
    {
        var c = await f.ClientAs("manager@demo.local");
        var res = await c.PostAsJsonAsync("/admin/categories", new { name = Uniq("Orphan"), parentId = Guid.NewGuid() });
        Assert.Equal(HttpStatusCode.BadRequest, res.StatusCode);
    }

    [Fact]
    public async Task DeleteCategory_WithChildren_409_in_use()
    {
        var c = await f.ClientAs("manager@demo.local");
        var parent = await Create(c, Uniq("Parent"));
        var pid = parent.GetProperty("id").GetGuid();
        var child = await Create(c, Uniq("Child"), pid);
        await AssertConflict(await c.DeleteAsync($"/admin/categories/{pid}"), "in_use");
        Assert.Equal(HttpStatusCode.NoContent, (await c.DeleteAsync($"/admin/categories/{child.GetProperty("id").GetGuid()}")).StatusCode);
        Assert.Equal(HttpStatusCode.NoContent, (await c.DeleteAsync($"/admin/categories/{pid}")).StatusCode);
    }

    [Fact]
    public async Task Reorder_SetsSortOrder()
    {
        var c = await f.ClientAs("manager@demo.local");
        var parent = (await Create(c, Uniq("Shelf"))).GetProperty("id").GetGuid();
        var a = (await Create(c, Uniq("A"), parent)).GetProperty("id").GetGuid();
        var b = (await Create(c, Uniq("B"), parent)).GetProperty("id").GetGuid();
        var d = (await Create(c, Uniq("C"), parent)).GetProperty("id").GetGuid();

        Assert.Equal(HttpStatusCode.NoContent, (await c.PostAsJsonAsync("/admin/categories/reorder", new { ids = new[] { d, a, b } })).StatusCode);

        var tree = await c.GetFromJsonAsync<JsonElement>("/admin/categories");
        var node = tree.EnumerateArray().Single(n => n.GetProperty("id").GetGuid() == parent);
        Assert.Equal([d, a, b], node.GetProperty("children").EnumerateArray().Select(n => n.GetProperty("id").GetGuid()));
    }

    [Fact]
    public async Task Staff_CanViewCategories_CannotCreate_403()
    {
        var c = await f.ClientAs("staff@demo.local");
        Assert.Equal(HttpStatusCode.OK, (await c.GetAsync("/admin/categories")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await c.PostAsJsonAsync("/admin/categories", new { name = Uniq("Nope") })).StatusCode);
    }

    [Fact]
    public async Task StaffWithProductsView_CanReadCategories()
    {
        var c = await UserWith(f, "products.view");
        Assert.Equal(HttpStatusCode.OK, (await c.GetAsync("/admin/categories")).StatusCode);
    }

    [Fact]
    public async Task Categories_RequireAuth()
    {
        Assert.Equal(HttpStatusCode.Unauthorized, (await f.Anonymous().GetAsync("/admin/categories")).StatusCode);
    }
}
