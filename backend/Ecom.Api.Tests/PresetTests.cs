using System.Net.Http.Json;
using System.Text.Json;
using Ecom.Api.Data;
using Ecom.Api.Data.Seed;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

namespace Ecom.Api.Tests;

[Collection("api")]
public class PresetTests(ApiFactory f)
{
    private static Dictionary<string, string?> Preset(string name) => new() { ["Seed:Preset"] = name };

    [Fact]
    public async Task Preset_Cars_SeedsCarTypeWithAttributes()
    {
        await using var v = f.Variant(Preset("cars"));
        using var scope = v.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var car = await db.ProductTypes.Include(t => t.Attributes).SingleAsync(t => t.Name == "Car");
        var keys = car.Attributes.Select(a => a.Key).ToList();
        foreach (var k in new[] { "make", "model", "year", "km_driven", "fuel", "transmission", "owners", "registration_state", "vin" })
            Assert.Contains(k, keys);
        Assert.False(car.Attributes.Single(a => a.Key == "vin").IsPublic);
        Assert.True(await db.Categories.AnyAsync(c => c.Slug == "hatchback"));
    }

    [Fact]
    public async Task Preset_RunTwice_NoDuplicates()
    {
        await using var v = f.Variant(Preset("kitchen"));
        using var scope = v.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        async Task<(int, int, int)> Counts() => (await db.ProductTypes.CountAsync(), await db.AttributeDefinitions.CountAsync(), await db.Categories.CountAsync());
        var before = await Counts();
        await Seeder.RunAsync(scope.ServiceProvider);
        await Seeder.RunAsync(scope.ServiceProvider);
        Assert.Equal(before, await Counts());
        Assert.Equal(1, await db.ProductTypes.CountAsync(t => t.Name == "Crockery"));
    }

    [Theory]
    [InlineData("supplements", "Supplement", "brand")]
    [InlineData("kitchen", "Crockery", "material")]
    public async Task Preset_SeedsType(string preset, string type, string key)
    {
        await using var v = f.Variant(Preset(preset));
        var owner = await v.ClientAs("owner@demo.local");
        var types = await owner.GetFromJsonAsync<JsonElement>("/admin/product-types");
        var id = types.EnumerateArray().Single(t => t.GetProperty("name").GetString() == type).GetProperty("id").GetGuid();
        var detail = await owner.GetFromJsonAsync<JsonElement>($"/admin/product-types/{id}");
        Assert.Contains(detail.GetProperty("attributes").EnumerateArray(), a => a.GetProperty("key").GetString() == key);
    }
}
