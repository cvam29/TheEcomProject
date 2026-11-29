using System.Net.Http.Json;
using System.Text.Json;

namespace Ecom.Api.Tests;

internal static class ProductHelpers
{
    public static async Task<Guid> NewType(HttpClient owner, params object[] attrs)
    {
        var t = await (await owner.PostAsJsonAsync("/admin/product-types", new { name = CatalogHelpers.Uniq("Type") })).Json();
        var id = t.GetProperty("id").GetGuid();
        foreach (var a in attrs) Assert.True((await owner.PostAsJsonAsync($"/admin/product-types/{id}/attributes", a)).IsSuccessStatusCode);
        return id;
    }

    public static async Task<Guid> NewCategory(HttpClient owner, Guid? parentId = null) =>
        (await (await owner.PostAsJsonAsync("/admin/categories", new { name = CatalogHelpers.Uniq("Cat"), parentId })).Json()).GetProperty("id").GetGuid();

    public static object Variant(string? sku = null, int stock = 10, Guid? id = null, uint? version = null, decimal price = 100m) => new
    {
        id, sku = sku ?? CatalogHelpers.Uniq("SKU"), name = "Default", options = new { Size = "M" }, price, stock,
        trackInventory = true, lowStockThreshold = 5, version,
    };

    public static object Body(Guid typeId, Guid catId, object[]? variants = null, object? attributes = null, string? description = null,
        string? hsn = "2106", decimal? gst = 18m, string status = "Active", string? name = null) => new
    {
        productTypeId = typeId, categoryId = catId, name = name ?? CatalogHelpers.Uniq("Product"), description, status,
        attributes = attributes ?? new { }, images = Array.Empty<string>(), hsnCode = hsn, gstRate = gst,
        variants = variants ?? [Variant()],
    };

    public static async Task<JsonElement> Create(HttpClient owner, object body)
    {
        var res = await owner.PostAsJsonAsync("/admin/products", body);
        Assert.Equal(System.Net.HttpStatusCode.Created, res.StatusCode);
        return await res.Json();
    }
}
