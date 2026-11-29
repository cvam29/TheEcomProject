using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using static Ecom.Api.Tests.CatalogHelpers;
using static Ecom.Api.Tests.ProductHelpers;

namespace Ecom.Api.Tests;

[Collection("api")]
public class StoreCatalogTests(ApiFactory f)
{
    private Task<HttpClient> Owner() => f.ClientAs("owner@demo.local");
    private HttpClient Store() => f.Anonymous();

    private static string Key() => "k" + Guid.NewGuid().ToString("N")[..8];
    private static object Attr(string key, string kind, string[]? options = null, bool filterable = true, bool isPublic = true, string? label = null) =>
        new { key, label = label ?? key, kind, options = options ?? [], isFilterable = filterable, isPublic };

    private static async Task<(Guid Id, string Slug, string Name)> Cat(HttpClient o, Guid? parent = null, bool active = true)
    {
        var name = Uniq("Cat");
        var c = await (await o.PostAsJsonAsync("/admin/categories", new { name, parentId = parent, isActive = active })).Json();
        return (c.GetProperty("id").GetGuid(), c.GetProperty("slug").GetString()!, name);
    }

    private static async Task<(Guid Id, string Name)> TypeNamed(HttpClient o, string name, params object[] attrs)
    {
        var t = await (await o.PostAsJsonAsync("/admin/product-types", new { name })).Json();
        var id = t.GetProperty("id").GetGuid();
        foreach (var a in attrs) Assert.True((await o.PostAsJsonAsync($"/admin/product-types/{id}/attributes", a)).IsSuccessStatusCode);
        return (id, name);
    }

    private static async Task<JsonElement> Prod(HttpClient o, Guid type, Guid cat, string status = "Active", object? attrs = null, string? name = null,
        decimal price = 100m, string? description = null, int stock = 10)
    {
        var res = await o.PostAsJsonAsync("/admin/products", Body(type, cat, [Variant(price: price, stock: stock)], attrs, description, status: status, name: name));
        Assert.Equal(HttpStatusCode.Created, res.StatusCode);
        return await res.Json();
    }

    private static string Esc(string s) => Uri.EscapeDataString(s);

    private async Task<JsonElement> List(string query, HttpStatusCode expected = HttpStatusCode.OK)
    {
        var res = await Store().GetAsync("/store/products?" + query);
        Assert.Equal(expected, res.StatusCode);
        return await res.Json();
    }

    private static string[] Names(JsonElement page) => page.GetProperty("items").EnumerateArray().Select(i => i.GetProperty("name").GetString()!).ToArray();
    private static string Name(JsonElement p) => p.GetProperty("name").GetString()!;

    [Fact]
    public async Task Store_RequiresKey_401()
    {
        Assert.Equal(HttpStatusCode.Unauthorized, (await f.NoKey().GetAsync("/store/products")).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await f.NoKey().GetAsync("/store/categories")).StatusCode);
    }

    [Fact]
    public async Task Products_OnlyActive()
    {
        var o = await Owner();
        var type = await NewType(o); var cat = await Cat(o);
        var active = await Prod(o, type, cat.Id, price: 49.5m, stock: 3);
        await Prod(o, type, cat.Id, "Draft"); await Prod(o, type, cat.Id, "Archived");
        var page = await List($"category={cat.Slug}");
        Assert.Equal(1, page.GetProperty("total").GetInt32());
        Assert.Equal(1, page.GetProperty("page").GetInt32());
        Assert.Equal(20, page.GetProperty("pageSize").GetInt32());
        var item = page.GetProperty("items")[0];
        Assert.Equal(active.GetProperty("id").GetGuid(), item.GetProperty("id").GetGuid());
        Assert.Equal(active.GetProperty("slug").GetString(), item.GetProperty("slug").GetString());
        Assert.Equal(49.5m, item.GetProperty("priceFrom").GetDecimal());
        Assert.Equal("Low", item.GetProperty("availability").GetString());
        Assert.Equal(JsonValueKind.Null, item.GetProperty("image").ValueKind);
        Assert.Equal(JsonValueKind.Null, item.GetProperty("compareAtPrice").ValueKind);
        Assert.Equal(JsonValueKind.Object, item.GetProperty("attributes").ValueKind);
    }

    [Fact]
    public async Task Products_Paging()
    {
        var o = await Owner();
        var type = await NewType(o); var cat = await Cat(o);
        for (var i = 0; i < 3; i++) await Prod(o, type, cat.Id, name: $"P{i} {Guid.NewGuid():N}"[..12]);
        var p2 = await List($"category={cat.Slug}&sort=name&page=2&pageSize=2");
        Assert.Equal(3, p2.GetProperty("total").GetInt32());
        Assert.Equal(1, p2.GetProperty("items").GetArrayLength());
        Assert.Equal(100, (await List($"category={cat.Slug}&pageSize=5000")).GetProperty("pageSize").GetInt32());
    }

    [Fact]
    public async Task Products_CategoryIncludesDescendants()
    {
        var o = await Owner();
        var type = await NewType(o);
        var parent = await Cat(o); var child = await Cat(o, parent.Id); var grand = await Cat(o, child.Id); var other = await Cat(o);
        await Prod(o, type, parent.Id); await Prod(o, type, child.Id); var c = await Prod(o, type, grand.Id); await Prod(o, type, other.Id);
        Assert.Equal(3, (await List($"category={parent.Slug}")).GetProperty("total").GetInt32());
        Assert.Equal(2, (await List($"category={child.Slug}")).GetProperty("total").GetInt32());
        Assert.Equal([Name(c)], Names(await List($"category={grand.Slug}")));
        Assert.Equal(0, (await List("category=no-such-category")).GetProperty("total").GetInt32());
    }

    [Fact]
    public async Task Products_ByCollection_InCollectionOrder()
    {
        var o = await Owner();
        var type = await NewType(o); var cat = await Cat(o);
        var a = await Prod(o, type, cat.Id, name: "Alpha " + Guid.NewGuid().ToString("N")[..6]);
        var b = await Prod(o, type, cat.Id, name: "Bravo " + Guid.NewGuid().ToString("N")[..6]);
        var c = await Prod(o, type, cat.Id, name: "Charlie " + Guid.NewGuid().ToString("N")[..6], status: "Draft");
        var d = await Prod(o, type, cat.Id, name: "Delta " + Guid.NewGuid().ToString("N")[..6]);
        var coll = await (await o.PostAsJsonAsync("/admin/collections", new { name = Uniq("Coll") })).Json();
        var slug = coll.GetProperty("slug").GetString();
        var ids = new[] { d, b, c, a }.Select(x => x.GetProperty("id").GetGuid()).ToArray();
        Assert.True((await o.PutAsJsonAsync($"/admin/collections/{coll.GetProperty("id").GetGuid()}/products", new { productIds = ids })).IsSuccessStatusCode);
        Assert.Equal([Name(d), Name(b), Name(a)], Names(await List($"collection={slug}"))); // draft skipped
        Assert.Equal([Name(a), Name(b), Name(d)], Names(await List($"collection={slug}&sort=name")));
        // an inactive collection is not visible
        await o.PutAsJsonAsync($"/admin/collections/{coll.GetProperty("id").GetGuid()}", new { name = coll.GetProperty("name").GetString(), isActive = false });
        Assert.Equal(0, (await List($"collection={slug}")).GetProperty("total").GetInt32());
    }

    [Fact]
    public async Task Products_ByProductType()
    {
        var o = await Owner();
        var (t1, n1) = await TypeNamed(o, Uniq("TypeA")); var (t2, _) = await TypeNamed(o, Uniq("TypeB"));
        var cat = await Cat(o);
        var a = await Prod(o, t1, cat.Id); await Prod(o, t2, cat.Id);
        Assert.Equal([Name(a)], Names(await List($"productType={Esc(n1.ToLowerInvariant())}&category={cat.Slug}")));
        Assert.Equal(2, (await List($"category={cat.Slug}")).GetProperty("total").GetInt32());
    }

    [Fact]
    public async Task Products_Search_q_CaseInsensitive()
    {
        var o = await Owner();
        var type = await NewType(o); var cat = await Cat(o);
        var tag = Guid.NewGuid().ToString("N")[..8];
        var a = await Prod(o, type, cat.Id, name: $"Whey Protein {tag}");
        await Prod(o, type, cat.Id, name: $"Creatine {tag}");
        Assert.Equal([Name(a)], Names(await List($"category={cat.Slug}&q={Esc("wHEY pro")}")));
        Assert.Equal(2, (await List($"category={cat.Slug}&q={tag.ToUpperInvariant()}")).GetProperty("total").GetInt32());
        Assert.Equal(0, (await List($"category={cat.Slug}&q={Esc("%")}")).GetProperty("total").GetInt32()); // wildcard is literal
    }

    [Fact]
    public async Task Products_PriceRange_And_Sort()
    {
        var o = await Owner();
        var type = await NewType(o); var cat = await Cat(o);
        await Prod(o, type, cat.Id, price: 50m); var mid = await Prod(o, type, cat.Id, price: 150m); await Prod(o, type, cat.Id, price: 500m);
        Assert.Equal([Name(mid)], Names(await List($"category={cat.Slug}&minPrice=100&maxPrice=200")));
        Assert.Equal(2, (await List($"category={cat.Slug}&minPrice=100")).GetProperty("total").GetInt32());
        Assert.Equal(2, (await List($"category={cat.Slug}&maxPrice=150")).GetProperty("total").GetInt32());
        var asc = (await List($"category={cat.Slug}&sort=price_asc")).GetProperty("items").EnumerateArray().Select(i => i.GetProperty("priceFrom").GetDecimal());
        Assert.Equal([50m, 150m, 500m], asc);
        var desc = (await List($"category={cat.Slug}&sort=price_desc")).GetProperty("items").EnumerateArray().Select(i => i.GetProperty("priceFrom").GetDecimal());
        Assert.Equal([500m, 150m, 50m], desc);
        await List($"category={cat.Slug}&sort=bogus", HttpStatusCode.BadRequest);
    }

    [Fact]
    public async Task Products_AttrEquality()
    {
        var o = await Owner();
        var (type, tn) = await TypeNamed(o, Uniq("T"), Attr("brand", "Select", ["Acme", "Zed"]), Attr("model", "Text"), Attr("dw", "Bool"));
        var cat = await Cat(o);
        var a = await Prod(o, type, cat.Id, attrs: new { brand = "Acme", model = "X1", dw = true });
        await Prod(o, type, cat.Id, attrs: new { brand = "Zed", model = "X2", dw = false });
        var q = $"productType={Esc(tn)}";
        Assert.Equal([Name(a)], Names(await List($"{q}&attr[brand]=Acme")));
        Assert.Equal([Name(a)], Names(await List($"{q}&attr[model]=X1")));
        Assert.Equal(0, (await List($"{q}&attr[model]=x1")).GetProperty("total").GetInt32()); // exact
        Assert.Equal([Name(a)], Names(await List($"{q}&attr[dw]=true")));
        Assert.Equal(1, (await List($"{q}&attr[dw]=false")).GetProperty("total").GetInt32());
        Assert.Equal(0, (await List($"{q}&attr[brand]=Nobody")).GetProperty("total").GetInt32());
        // the product comes back with its public attributes
        var item = (await List($"{q}&attr[brand]=Acme")).GetProperty("items")[0].GetProperty("attributes");
        Assert.Equal("Acme", item.GetProperty("brand").GetString());
        Assert.True(item.GetProperty("dw").GetBoolean());
    }

    [Fact]
    public async Task Products_AttrNumberRange()
    {
        var o = await Owner();
        var (type, tn) = await TypeNamed(o, Uniq("T"), Attr("year", "Number"));
        var cat = await Cat(o);
        foreach (var y in new[] { 2010, 2015, 2020 }) await Prod(o, type, cat.Id, attrs: new { year = y }, name: $"Car {y} {Guid.NewGuid():N}"[..20]);
        var q = $"productType={Esc(tn)}&sort=name";
        Assert.Equal(["Car 2015"], Names(await List($"{q}&attr[year]=2012..2016")).Select(n => n[..8]));
        Assert.Equal(["Car 2010", "Car 2015"], Names(await List($"{q}&attr[year]=..2015")).Select(n => n[..8]));
        Assert.Equal(["Car 2015", "Car 2020"], Names(await List($"{q}&attr[year]=2015..")).Select(n => n[..8]));
        Assert.Equal(["Car 2020"], Names(await List($"{q}&attr[year]=2020")).Select(n => n[..8]));
        Assert.Equal(["Car 2010", "Car 2015"], Names(await List($"{q}&attr[year]=2010..2015")).Select(n => n[..8])); // inclusive
        Assert.Equal(0, (await List($"{q}&attr[year]=2016..2019")).GetProperty("total").GetInt32());
    }

    [Fact]
    public async Task Products_AttrMultiValue_OR_DifferentKeys_AND()
    {
        var o = await Owner();
        var (type, tn) = await TypeNamed(o, Uniq("T"), Attr("brand", "Select", ["A", "B", "C"]), Attr("year", "Number"));
        var cat = await Cat(o);
        await Prod(o, type, cat.Id, attrs: new { brand = "A", year = 2010 }); await Prod(o, type, cat.Id, attrs: new { brand = "B", year = 2020 });
        await Prod(o, type, cat.Id, attrs: new { brand = "C", year = 2020 });
        var q = $"productType={Esc(tn)}";
        Assert.Equal(2, (await List($"{q}&attr[brand]=A&attr[brand]=B")).GetProperty("total").GetInt32());
        Assert.Equal(1, (await List($"{q}&attr[brand]=A&attr[brand]=B&attr[year]=2020")).GetProperty("total").GetInt32());
        Assert.Equal(3, (await List($"{q}&attr[year]=2010&attr[year]=2020")).GetProperty("total").GetInt32());
        Assert.Equal(2, (await List($"{q}&attr[year]=2010..2010&attr[year]=2020..2020&attr[brand]=A&attr[brand]=C")).GetProperty("total").GetInt32());
    }

    [Fact]
    public async Task Products_BadAttrFilter_400()
    {
        var o = await Owner();
        var (type, tn) = await TypeNamed(o, Uniq("T"), Attr("year", "Number"), Attr("dw", "Bool"), Attr("brand", "Select", ["A"]), Attr("hidden", "Text", filterable: false));
        var cat = await Cat(o);
        await Prod(o, type, cat.Id, attrs: new { year = 2015, brand = "A", hidden = "h" });
        var q = $"productType={Esc(tn)}";
        foreach (var bad in new[] { "attr[year]=abc", "attr[year]=1..x", "attr[year]=1..2..3", "attr[year]=", "attr[nope]=x", "attr[dw]=maybe", "attr[hidden]=h", "attr[]=x", "attr[year]=1e999" })
        {
            var res = await Store().GetAsync($"/store/products?{q}&{bad}");
            Assert.True(res.StatusCode == HttpStatusCode.BadRequest, $"{bad} gave {(int)res.StatusCode}");
            Assert.Equal("application/problem+json", res.Content.Headers.ContentType?.MediaType);
        }
        // unknown key without a product type too (merged definitions)
        await List("attr[nope_" + Key() + "]=x", HttpStatusCode.BadRequest);
        Assert.Equal(1, (await List($"{q}&attr[year]=2015")).GetProperty("total").GetInt32()); // a good filter still works
    }

    [Fact]
    public async Task Products_AttrKeysDifferingOnlyByCase_400()
    {
        var o = await Owner();
        var k = Key();
        await NewType(o, Attr(k, "Text"));
        var upper = k.ToUpperInvariant();
        await List($"attr[{k}]=a&attr[{upper}]=b", HttpStatusCode.BadRequest);
        await List($"attr[{upper}]=a&attr[{k}]=b", HttpStatusCode.BadRequest);
        await List($"attr[{k}]=a&attr[{k}]=b"); // the same key twice is an OR, still fine
    }

    [Fact]
    public async Task Products_NoVariants_PriceFromNull()
    {
        var o = await Owner();
        var type = await NewType(o); var cat = await Cat(o);
        var id = (await Prod(o, type, cat.Id)).GetProperty("id").GetGuid();
        await OrderHelpers.Db(f, db => Microsoft.EntityFrameworkCore.EntityFrameworkQueryableExtensions.ExecuteDeleteAsync(
            db.ProductVariants.Where(v => v.ProductId == id)));
        var item = (await List($"category={cat.Slug}")).GetProperty("items")[0];
        Assert.Equal(JsonValueKind.Null, item.GetProperty("priceFrom").ValueKind);
    }

    [Fact]
    public async Task Products_PrivateAttr_NotFilterable_NotReturned()
    {
        var o = await Owner();
        var (type, tn) = await TypeNamed(o, Uniq("T"), Attr("make", "Text"), Attr("vin", "Text", isPublic: false, filterable: true, label: "VIN"),
            Attr("note", "Text", isPublic: false, filterable: false));
        var cat = await Cat(o);
        var p = await Prod(o, type, cat.Id, attrs: new { make = "Maruti", vin = "SECRETVIN123", note = "SECRETNOTE" }, description: "<p>ok</p>");
        var q = $"productType={Esc(tn)}";

        var res = await Store().GetAsync($"/store/products?{q}&attr[vin]=SECRETVIN123");
        Assert.Equal(HttpStatusCode.BadRequest, res.StatusCode);
        Assert.DoesNotContain("SECRETVIN123", await res.Content.ReadAsStringAsync());
        Assert.Equal(HttpStatusCode.BadRequest, (await Store().GetAsync($"/store/products?{q}&attr[note]=SECRETNOTE")).StatusCode);

        var listBody = await (await Store().GetAsync($"/store/products?{q}")).Content.ReadAsStringAsync();
        Assert.Contains("Maruti", listBody);
        Assert.DoesNotContain("SECRETVIN123", listBody); Assert.DoesNotContain("SECRETNOTE", listBody); Assert.DoesNotContain("\"vin\"", listBody);

        var detail = await Store().GetAsync($"/store/products/{p.GetProperty("slug").GetString()}");
        var detailBody = await detail.Content.ReadAsStringAsync();
        Assert.Contains("Maruti", detailBody);
        Assert.DoesNotContain("SECRETVIN123", detailBody); Assert.DoesNotContain("SECRETNOTE", detailBody); Assert.DoesNotContain("\"vin\"", detailBody);

        var attrs = await (await Store().GetAsync($"/store/attributes?productType={Esc(tn)}")).Content.ReadAsStringAsync();
        Assert.DoesNotContain("vin", attrs);
    }

    [Fact]
    public async Task Attributes_ByType()
    {
        var o = await Owner();
        var (_, tn) = await TypeNamed(o, Uniq("T"), Attr("brand", "Select", ["A", "B"], label: "Brand"), Attr("year", "Number"),
            Attr("vin", "Text", isPublic: false), Attr("colour", "Text", filterable: false));
        var res = await Store().GetAsync($"/store/attributes?productType={Esc(tn)}");
        Assert.Equal(HttpStatusCode.OK, res.StatusCode);
        var list = (await res.Json()).EnumerateArray().ToArray();
        Assert.Equal(["brand", "year"], list.Select(a => a.GetProperty("key").GetString()));
        Assert.Equal("Brand", list[0].GetProperty("label").GetString());
        Assert.Equal("Select", list[0].GetProperty("kind").GetString());
        Assert.Equal(["A", "B"], list[0].GetProperty("options").EnumerateArray().Select(x => x.GetString()));
        Assert.Equal("Number", list[1].GetProperty("kind").GetString());
        Assert.Equal(0, list[1].GetProperty("options").GetArrayLength());
        Assert.Equal(HttpStatusCode.NotFound, (await Store().GetAsync("/store/attributes?productType=NoSuchType" + Key())).StatusCode);
    }

    [Fact]
    public async Task Attributes_MergedAcrossTypes()
    {
        var o = await Owner();
        string sel = Key(), clash = Key(), only = Key(), priv = Key();
        var sfx = Guid.NewGuid().ToString("N")[..6];
        await TypeNamed(o, "Aaa" + sfx, Attr(sel, "Select", ["x", "y"], label: "First"), Attr(clash, "Text"), Attr(only, "Bool"), Attr(priv, "Text"));
        await TypeNamed(o, "Bbb" + sfx, Attr(sel, "Select", ["y", "z"], label: "Second"), Attr(clash, "Number"), Attr(priv, "Text", isPublic: false));
        var list = (await (await Store().GetAsync("/store/attributes")).Json()).EnumerateArray().ToList();
        var byKey = list.ToDictionary(a => a.GetProperty("key").GetString()!);
        Assert.Equal("First", byKey[sel].GetProperty("label").GetString());
        Assert.Equal(["x", "y", "z"], byKey[sel].GetProperty("options").EnumerateArray().Select(x => x.GetString()).Order());
        Assert.False(byKey.ContainsKey(clash)); // kind conflict
        Assert.True(byKey.ContainsKey(only));
        Assert.False(byKey.ContainsKey(priv)); // private in one type: never offered as a filter
        Assert.Equal(1, list.Count(a => a.GetProperty("key").GetString() == sel));
    }

    [Fact]
    public async Task Collections_OnlyActive()
    {
        var o = await Owner();
        var live = await (await o.PostAsJsonAsync("/admin/collections", new { name = Uniq("Live"), description = "d", imageUrl = "https://x.test/i.png" })).Json();
        var off = await (await o.PostAsJsonAsync("/admin/collections", new { name = Uniq("Off"), isActive = false })).Json();
        var list = (await (await Store().GetAsync("/store/collections")).Json()).EnumerateArray().ToArray();
        var row = Assert.Single(list, c => c.GetProperty("slug").GetString() == live.GetProperty("slug").GetString());
        Assert.Equal("d", row.GetProperty("description").GetString());
        Assert.Equal("https://x.test/i.png", row.GetProperty("imageUrl").GetString());
        Assert.Equal(live.GetProperty("name").GetString(), row.GetProperty("name").GetString());
        Assert.DoesNotContain(list, c => c.GetProperty("slug").GetString() == off.GetProperty("slug").GetString());
    }

    [Fact]
    public async Task Categories_ActiveTree()
    {
        var o = await Owner();
        var parent = await Cat(o); var child = await Cat(o, parent.Id); var hidden = await Cat(o, parent.Id, active: false);
        var tree = await (await Store().GetAsync("/store/categories")).Json();
        var node = tree.EnumerateArray().Single(n => n.GetProperty("slug").GetString() == parent.Slug);
        var kids = node.GetProperty("children").EnumerateArray().Select(c => c.GetProperty("slug").GetString()!).ToArray();
        Assert.Equal([child.Slug], kids);
        Assert.DoesNotContain(hidden.Slug, tree.ToString());
    }

    [Fact]
    public async Task ProductBySlug_Active_Shape()
    {
        var o = await Owner();
        var (type, _) = await TypeNamed(o, Uniq("T"), Attr("brand", "Select", ["A"], label: "Brand"), Attr("vin", "Text", isPublic: false));
        var cat = await Cat(o);
        var p = await Prod(o, type, cat.Id, attrs: new { brand = "A", vin = "V" }, price: 80m);
        var res = await Store().GetAsync($"/store/products/{p.GetProperty("slug").GetString()}");
        Assert.Equal(HttpStatusCode.OK, res.StatusCode);
        var d = await res.Json();
        Assert.Equal(p.GetProperty("id").GetGuid(), d.GetProperty("id").GetGuid());
        Assert.Equal(cat.Slug, d.GetProperty("category").GetProperty("slug").GetString());
        Assert.Equal(cat.Name, d.GetProperty("category").GetProperty("name").GetString());
        Assert.Equal(JsonValueKind.String, d.GetProperty("productType").ValueKind);
        var attr = Assert.Single(d.GetProperty("attributes").EnumerateArray());
        Assert.Equal("brand", attr.GetProperty("key").GetString()); Assert.Equal("Brand", attr.GetProperty("label").GetString()); Assert.Equal("A", attr.GetProperty("value").GetString());
        var v = Assert.Single(d.GetProperty("variants").EnumerateArray());
        Assert.Equal(80m, v.GetProperty("price").GetDecimal());
        Assert.Equal("InStock", v.GetProperty("availability").GetString());
        Assert.Equal("M", v.GetProperty("options").GetProperty("size").GetString());
        Assert.Equal(0, d.GetProperty("images").GetArrayLength());
        Assert.False(v.TryGetProperty("stock", out _)); // stock counts are not public
        Assert.False(v.TryGetProperty("sku", out _));
    }

    [Fact]
    public async Task ProductBySlug_Draft_404()
    {
        var o = await Owner();
        var type = await NewType(o); var cat = await Cat(o);
        foreach (var status in new[] { "Draft", "Archived" })
        {
            var p = await Prod(o, type, cat.Id, status);
            Assert.Equal(HttpStatusCode.NotFound, (await Store().GetAsync($"/store/products/{p.GetProperty("slug").GetString()}")).StatusCode);
        }
        Assert.Equal(HttpStatusCode.NotFound, (await Store().GetAsync("/store/products/no-such-slug-" + Key())).StatusCode);
    }

    [Fact]
    public async Task ProductBySlug_DescriptionIsSanitisedHtml()
    {
        var o = await Owner();
        var type = await NewType(o); var cat = await Cat(o);
        var p = await Prod(o, type, cat.Id, description: "<p onclick=\"x()\">Hello <strong>you</strong></p><script>alert(1)</script><a href=\"javascript:alert(1)\">l</a>");
        var d = await (await Store().GetAsync($"/store/products/{p.GetProperty("slug").GetString()}")).Json();
        var html = d.GetProperty("description").GetString()!;
        Assert.Contains("<p>Hello <strong>you</strong></p>", html);
        Assert.DoesNotContain("script", html); Assert.DoesNotContain("alert", html); Assert.DoesNotContain("onclick", html); Assert.DoesNotContain("javascript", html);
    }

    [Fact]
    public async Task RateLimit_SameClientIp_429_DifferentIp_OK()
    {
        await using var v = f.Variant(new Dictionary<string, string?> { ["RateLimit:PermitLimit"] = "3" });
        HttpClient As(string ip) { var c = v.Anonymous(); c.DefaultRequestHeaders.Add("X-Client-IP", ip); return c; }
        var a = As("203.0.113.7");
        for (var i = 0; i < 3; i++) Assert.Equal(HttpStatusCode.OK, (await a.GetAsync("/store/settings")).StatusCode);
        var blocked = await a.GetAsync("/store/categories");
        Assert.Equal(HttpStatusCode.TooManyRequests, blocked.StatusCode);
        Assert.Equal("application/problem+json", blocked.Content.Headers.ContentType?.MediaType);
        Assert.Equal(HttpStatusCode.OK, (await As("203.0.113.8").GetAsync("/store/settings")).StatusCode);
        // /auth shares the per-IP budget; /health is not limited
        Assert.Equal(HttpStatusCode.TooManyRequests, (await a.PostAsJsonAsync("/auth/login", new { email = "x@y.z", password = "p" })).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await a.GetAsync("/health")).StatusCode);
        // a keyless caller can neither spoof an IP nor use up someone's budget
        var spoof = v.NoKey(); spoof.DefaultRequestHeaders.Add("X-Client-IP", "203.0.113.9");
        Assert.Equal(HttpStatusCode.Unauthorized, (await spoof.GetAsync("/store/settings")).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await As("203.0.113.9").GetAsync("/store/settings")).StatusCode);
    }
}
