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
    /// <summary>The preset seeds on first boot only, so each test starts an API on its own empty database.</summary>
    private ApiFactory Fresh(string preset) => f.Variant(new Dictionary<string, string?> { ["Seed:Preset"] = preset, ["ConnectionStrings:Db"] = f.FreshDb() });

    [Fact]
    public async Task Preset_Cars_SeedsCarTypeWithAttributes()
    {
        await using var v = Fresh("cars");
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
        await using var v = Fresh("kitchen");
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
        await using var v = Fresh(preset);
        var owner = await v.ClientAs("owner@demo.local");
        var types = await owner.GetFromJsonAsync<JsonElement>("/admin/product-types");
        var id = types.EnumerateArray().Single(t => t.GetProperty("name").GetString() == type).GetProperty("id").GetGuid();
        var detail = await owner.GetFromJsonAsync<JsonElement>($"/admin/product-types/{id}");
        Assert.Contains(detail.GetProperty("attributes").EnumerateArray(), a => a.GetProperty("key").GetString() == key);
    }

    [Fact]
    public Task Preset_Supplements_SeedsDemoProducts() => AssertDemoProducts("supplements", "Supplement", "2106", 8);

    [Fact]
    public async Task Preset_Supplements_SeedsBestsellersCollection_InOrder()
    {
        await using var v = Fresh("supplements");
        var c = v.Anonymous();
        var collections = await c.GetFromJsonAsync<JsonElement>("/store/collections");
        Assert.Contains(collections.EnumerateArray(), x => x.GetProperty("name").GetString() == "Bestsellers" && x.GetProperty("slug").GetString() == "bestsellers");
        var list = await c.GetFromJsonAsync<JsonElement>("/store/products?collection=bestsellers");
        Assert.Equal(["whey-protein-isolate", "creatine-monohydrate", "daily-multivitamin", "pre-workout-energy"],
            list.GetProperty("items").EnumerateArray().Select(p => p.GetProperty("slug").GetString()!).ToArray());
    }

    [Fact]
    public async Task Preset_Supplements_VariantsHaveOptions_AndOneIsOutOfStock()
    {
        await using var v = Fresh("supplements");
        using var scope = v.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var products = await db.Products.AsNoTracking().Include(p => p.Variants).ToListAsync();
        Assert.Equal(8, products.Count);
        Assert.All(products, p => Assert.Equal(ProductStatus.Active, p.Status));
        Assert.All(products.SelectMany(p => p.Variants), x =>
        {
            Assert.NotEmpty(x.Options);
            Assert.Equal(string.Join(" ", x.Options.Select(o => o.Value!.GetValue<string>())), x.Name);
        });

        var c = v.Anonymous();
        async Task<Dictionary<string, string>> Availability(string slug) =>
            (await c.GetFromJsonAsync<JsonElement>($"/store/products/{slug}")).GetProperty("variants").EnumerateArray()
                .ToDictionary(x => x.GetProperty("name").GetString()!, x => x.GetProperty("availability").GetString()!);
        var wpi = await Availability("whey-protein-isolate");
        Assert.Equal(5, wpi.Count);
        Assert.Equal("OutOfStock", wpi["2 kg Mango"]);
        Assert.Equal("Low", wpi["1 kg Kesar pista"]);
        Assert.Equal("Low", (await Availability("pre-workout-energy"))["250 g Citrus"]);

        var items = (await c.GetFromJsonAsync<JsonElement>("/store/products?pageSize=50")).GetProperty("items").EnumerateArray()
            .ToDictionary(x => x.GetProperty("slug").GetString()!);
        Assert.Equal("OutOfStock", items["bcaa-recovery"].GetProperty("availability").GetString());
        Assert.Equal(5, items["whey-protein-isolate"].GetProperty("variantCount").GetInt32());
    }

    [Fact]
    public async Task Preset_Collections_RunTwice_NoDuplicates()
    {
        await using var v = Fresh("supplements"); // seeded at boot
        using var scope = v.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        await PresetSeeder.RunAsync(db, "supplements"); // the per-key pass (Seeder.RunAsync would skip: types exist)
        await PresetSeeder.RunAsync(db, "supplements");
        var coll = await db.Collections.AsNoTracking().SingleAsync(c => c.Slug == "bestsellers");
        var orders = await db.CollectionProducts.Where(cp => cp.CollectionId == coll.Id).OrderBy(cp => cp.SortOrder).Select(cp => cp.SortOrder).ToListAsync();
        Assert.Equal([0, 1, 2, 3], orders);
        Assert.Equal(8, await db.Products.CountAsync());
    }

    [Theory]
    [InlineData("kitchen", "Crockery", "6911", 2)]
    [InlineData("cars", "Car", "8703", 2)]
    public Task Preset_SeedsDemoProducts(string preset, string typeName, string hsn, int min) => AssertDemoProducts(preset, typeName, hsn, min);

    private async Task AssertDemoProducts(string preset, string typeName, string hsn, int min)
    {
        await using var v = Fresh(preset);
        using var scope = v.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var products = await db.Products.Include(p => p.Variants).Where(p => db.ProductTypes.Any(t => t.Id == p.ProductTypeId && t.Name == typeName)).ToListAsync();
        Assert.True(products.Count >= min);
        Assert.All(products, p =>
        {
            Assert.NotEmpty(p.Variants);
            Assert.Equal(hsn, p.HsnCode);
            Assert.Equal(18m, p.GstRate);
            Assert.Equal(ProductStatus.Active, p.Status);
        });
        if (preset == "cars") Assert.All(products, p => { Assert.Single(p.Variants); Assert.Equal(1, p.Variants[0].Stock); });
        var n = await db.Products.CountAsync();
        await Seeder.RunAsync(scope.ServiceProvider);
        Assert.Equal(n, await db.Products.CountAsync());
    }

    [Fact]
    public async Task Preset_DeletedDemoProduct_StaysDeleted_AfterRestartSeed()
    {
        await using var v = Fresh("cars");
        using var scope = v.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        Assert.True(await db.Products.AnyAsync(p => p.Slug == "demo-suv-2021")); // fresh DB: preset applied
        await db.Products.Where(p => p.Slug == "demo-suv-2021").ExecuteDeleteAsync();
        await Seeder.RunAsync(scope.ServiceProvider); // what every later start does
        Assert.False(await db.Products.AnyAsync(p => p.Slug == "demo-suv-2021"));
        await using var restarted = v.Variant(new Dictionary<string, string?>()); // a second boot on the same DB
        using var s2 = restarted.Services.CreateScope();
        Assert.False(await s2.ServiceProvider.GetRequiredService<AppDbContext>().Products.AnyAsync(p => p.Slug == "demo-suv-2021"));
    }

    [Fact]
    public async Task Preset_ExistingSku_SkipsProduct_DoesNotThrow()
    {
        await using var v = Fresh("cars");
        var owner = await v.ClientAs("owner@demo.local");
        using var scope = v.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        await db.Products.Where(p => p.Slug == "demo-suv-2021").ExecuteDeleteAsync();
        var type = await ProductHelpers.NewType(owner); var cat = await ProductHelpers.NewCategory(owner);
        await ProductHelpers.Create(owner, ProductHelpers.Body(type, cat, [ProductHelpers.Variant("CAR-SUV-2021")]));
        await PresetSeeder.RunAsync(db, "cars"); // the per-key pass; used to throw 23505
        Assert.False(await db.Products.AnyAsync(p => p.Slug == "demo-suv-2021"));
        Assert.True(await db.Products.AnyAsync(p => p.Slug == "demo-hatchback-2019"));
    }
}
