using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using static Ecom.Api.Tests.CatalogHelpers;

namespace Ecom.Api.Tests;

[Collection("api")]
public class CatalogValidationTests(ApiFactory f)
{
    private async Task<HttpClient> Mgr() => await f.ClientAs("manager@demo.local");

    private static async Task<Guid> Cat(HttpClient c, string name, Guid? parent = null, string? slug = null)
    {
        var res = await c.PostAsJsonAsync("/admin/categories", new { name, slug, parentId = parent });
        Assert.Equal(HttpStatusCode.Created, res.StatusCode);
        return (await res.Json()).GetProperty("id").GetGuid();
    }

    private static object Put(string name, Guid? parent = null, string? slug = null) => new { name, slug, parentId = parent };

    [Fact]
    public async Task CreateCategory_OverlongSlug_400()
    {
        var c = await Mgr();
        var res = await c.PostAsJsonAsync("/admin/categories", new { name = Uniq("Long"), slug = new string('a', 201) });
        Assert.Equal(HttpStatusCode.BadRequest, res.StatusCode);
    }

    [Fact]
    public async Task WhitespaceNames_400()
    {
        var c = await Mgr();
        Assert.Equal(HttpStatusCode.BadRequest, (await c.PostAsJsonAsync("/admin/categories", new { name = "   ", slug = Uniq("ok").Replace(' ', '-').ToLowerInvariant() })).StatusCode);
        var id = await Cat(c, Uniq("Cat"));
        Assert.Equal(HttpStatusCode.BadRequest, (await c.PutAsJsonAsync($"/admin/categories/{id}", Put("  "))).StatusCode);

        Assert.Equal(HttpStatusCode.BadRequest, (await c.PostAsJsonAsync("/admin/product-types", new { name = "   " })).StatusCode);
        var t = (await (await c.PostAsJsonAsync("/admin/product-types", new { name = Uniq("T") })).Json()).GetProperty("id").GetGuid();
        Assert.Equal(HttpStatusCode.BadRequest, (await c.PutAsJsonAsync($"/admin/product-types/{t}", new { name = " " })).StatusCode);
        var url = $"/admin/product-types/{t}/attributes";
        Assert.Equal(HttpStatusCode.BadRequest, (await c.PostAsJsonAsync(url, new { key = "k", label = "  ", kind = "Text" })).StatusCode);
        var a = (await (await c.PostAsJsonAsync(url, new { key = "k", label = "K", kind = "Text" })).Json()).GetProperty("id").GetGuid();
        Assert.Equal(HttpStatusCode.BadRequest, (await c.PutAsJsonAsync($"{url}/{a}", new { key = "k", label = " ", kind = "Text" })).StatusCode);
    }

    [Fact]
    public async Task UpdateCategory_Cycle_400()
    {
        var c = await Mgr();
        var p = await Cat(c, Uniq("P"));
        var ch = await Cat(c, Uniq("C"), p);
        Assert.Equal(HttpStatusCode.BadRequest, (await c.PutAsJsonAsync($"/admin/categories/{p}", Put(Uniq("P"), ch))).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await c.PutAsJsonAsync($"/admin/categories/{p}", Put(Uniq("P"), p))).StatusCode);
    }

    [Fact]
    public async Task UpdateCategory_UnknownParent_400_UnknownId_404_DuplicateSlug_409()
    {
        var c = await Mgr();
        var a = await Cat(c, Uniq("A"));
        var slugB = Uniq("b").Replace(' ', '-').ToLowerInvariant();
        await Cat(c, Uniq("B"), slug: slugB);
        Assert.Equal(HttpStatusCode.BadRequest, (await c.PutAsJsonAsync($"/admin/categories/{a}", Put(Uniq("A"), Guid.NewGuid()))).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await c.PutAsJsonAsync($"/admin/categories/{Guid.NewGuid()}", Put(Uniq("A")))).StatusCode);
        await AssertConflict(await c.PutAsJsonAsync($"/admin/categories/{a}", Put(Uniq("A"), slug: slugB)), "duplicate", "slug");
    }

    [Fact]
    public async Task UpdateCategory_ChangeParent_AppendsToNewSiblings()
    {
        var c = await Mgr();
        var p = await Cat(c, Uniq("P"));
        var x = await Cat(c, Uniq("X"), p);
        var y = await Cat(c, Uniq("Y"), p);
        var loose = await Cat(c, Uniq("Loose"));
        Assert.Equal(HttpStatusCode.OK, (await c.PutAsJsonAsync($"/admin/categories/{loose}", Put(Uniq("Loose"), p))).StatusCode);
        var tree = await c.GetFromJsonAsync<JsonElement>("/admin/categories");
        var node = tree.EnumerateArray().Single(n => n.GetProperty("id").GetGuid() == p);
        Assert.Equal([x, y, loose], node.GetProperty("children").EnumerateArray().Select(n => n.GetProperty("id").GetGuid()));
    }

    [Fact]
    public async Task Reorder_UnknownId_400()
    {
        var c = await Mgr();
        Assert.Equal(HttpStatusCode.BadRequest, (await c.PostAsJsonAsync("/admin/categories/reorder", new { ids = new[] { Guid.NewGuid() } })).StatusCode);
        var t = (await (await c.PostAsJsonAsync("/admin/product-types", new { name = Uniq("T") })).Json()).GetProperty("id").GetGuid();
        Assert.Equal(HttpStatusCode.BadRequest, (await c.PostAsJsonAsync($"/admin/product-types/{t}/attributes/reorder", new { ids = new[] { Guid.NewGuid() } })).StatusCode);
    }

    [Theory]
    [InlineData("Protein & Vitamins!", "protein-vitamins")]
    [InlineData("  Crème Brûlée  ", "creme-brulee")]
    [InlineData("Mugs / Cups (6-pack)", "mugs-cups-6-pack")]
    public async Task Slug_FromPunctuationAndDiacritics(string name, string slug)
    {
        var c = await Mgr();
        // a fixed slug could already exist from a previous run of the same DB, so tolerate 409 and check the slug generation directly
        Assert.Equal(slug, Ecom.Api.Features.Catalog.CategoryEndpoints.Slugify(name));
        var res = await c.PostAsJsonAsync("/admin/categories", new { name });
        Assert.Contains(res.StatusCode, new[] { HttpStatusCode.Created, HttpStatusCode.Conflict });
        if (res.StatusCode == HttpStatusCode.Created) Assert.Equal(slug, (await res.Json()).GetProperty("slug").GetString());
    }

    [Fact]
    public async Task NonAsciiName_NeedsExplicitSlug()
    {
        var c = await Mgr();
        Assert.Equal(HttpStatusCode.BadRequest, (await c.PostAsJsonAsync("/admin/categories", new { name = "मसाले" })).StatusCode);
        var slug = Uniq("masale").Replace(' ', '-').ToLowerInvariant();
        var res = await c.PostAsJsonAsync("/admin/categories", new { name = "मसाले", slug });
        Assert.Equal(HttpStatusCode.Created, res.StatusCode);
    }
}
