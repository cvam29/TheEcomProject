using System.Reflection;
using System.Text.Json;
using System.Text.Json.Nodes;
using Ecom.Api.Features.Catalog;
using Microsoft.EntityFrameworkCore;

namespace Ecom.Api.Data.Seed;

/// <summary>
/// Seeds a vertical preset (<c>Seed:Preset</c> = supplements|cars|kitchen) from an embedded JSON resource.
/// Startup runs it on first boot only (see <see cref="Seeder"/>). Within a run it is idempotent: keyed by type name,
/// attribute key (within the type), category slug, product slug/SKU and collection slug; existing rows are left alone.
/// Collections are added Active, their products in the listed order.
/// </summary>
public static class PresetSeeder
{
    private record PresetFile(List<PresetType>? ProductTypes, List<PresetCategory>? Categories, List<PresetProduct>? Products,
        List<PresetCollection>? Collections);
    private record PresetCollection(string Name, string Slug, string? Description, List<string>? Products);
    private record PresetType(string Name, List<AttributeDefinition>? Attributes);
    private record PresetVariant(string Sku, string Name, JsonObject? Options, decimal Price, decimal? CompareAtPrice, int Stock);
    private record PresetProduct(string Type, string Category, string Name, string Slug, string? Description, string? HsnCode, decimal GstRate,
        JsonObject? Attributes, List<PresetVariant> Variants);
    private record PresetCategory(string Name, string? Slug, List<PresetCategory>? Children);

    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    public static async Task RunAsync(AppDbContext db, string preset, ILogger? log = null)
    {
        var resource = $"Presets.{preset}.json";
        await using var stream = typeof(PresetSeeder).Assembly.GetManifestResourceStream(resource)
            ?? throw new InvalidOperationException($"Unknown Seed:Preset '{preset}' (expected supplements, cars or kitchen)");
        var file = await JsonSerializer.DeserializeAsync<PresetFile>(stream, Json) ?? new(null, null, null, null);

        foreach (var t in file.ProductTypes ?? [])
        {
            var type = await db.ProductTypes.Include(x => x.Attributes).FirstOrDefaultAsync(x => x.Name == t.Name);
            if (type is null) db.ProductTypes.Add(type = new ProductType { Name = t.Name });
            foreach (var a in t.Attributes ?? [])
            {
                if (type.Attributes.Any(x => x.Key == a.Key)) continue;
                a.Id = Guid.CreateVersion7();
                a.SortOrder = type.Attributes.Count == 0 ? 0 : type.Attributes.Max(x => x.SortOrder) + 1;
                type.Attributes.Add(a);
            }
        }
        await db.SaveChangesAsync();
        await AddCategories(db, file.Categories ?? [], null);
        foreach (var x in file.Products ?? [])
        {
            if (await db.Products.AnyAsync(p => p.Slug == x.Slug)) continue; // idempotent by slug
            var skus = x.Variants.Select(v => v.Sku).ToList();
            if (await db.ProductVariants.AnyAsync(v => skus.Contains(v.Sku)))
            {
                log?.LogWarning("Preset product {Slug} skipped: one of its SKUs already exists", x.Slug);
                continue;
            }
            var type = await db.ProductTypes.FirstAsync(t => t.Name == x.Type);
            var cat = await db.Categories.FirstAsync(c => c.Slug == x.Category);
            var product = new Product
            {
                ProductTypeId = type.Id, CategoryId = cat.Id, Name = x.Name, Slug = x.Slug, Description = x.Description ?? "",
                Status = ProductStatus.Active, HsnCode = x.HsnCode, GstRate = x.GstRate, Attributes = x.Attributes ?? new JsonObject(),
                Variants = x.Variants.Select((v, i) => new ProductVariant
                {
                    Sku = v.Sku, Name = v.Name, Options = v.Options ?? new JsonObject(), Price = v.Price, CompareAtPrice = v.CompareAtPrice, Stock = v.Stock, SortOrder = i,
                }).ToList(),
            };
            db.Products.Add(product);
            await db.SaveChangesAsync();
        }
        foreach (var c in file.Collections ?? [])
        {
            if (await db.Collections.AnyAsync(x => x.Slug == c.Slug)) continue; // idempotent by slug
            var slugs = (c.Products ?? []).Distinct().ToList();
            var ids = await db.Products.Where(p => slugs.Contains(p.Slug)).ToDictionaryAsync(p => p.Slug, p => p.Id);
            foreach (var missing in slugs.Where(s => !ids.ContainsKey(s)))
                log?.LogWarning("Preset collection {Collection}: product {Slug} not found, skipped", c.Slug, missing);
            db.Collections.Add(new Collection
            {
                Name = c.Name, Slug = c.Slug, Description = c.Description, IsActive = true,
                Products = slugs.Where(ids.ContainsKey).Select((s, i) => new CollectionProduct { ProductId = ids[s], SortOrder = i }).ToList(),
            });
            await db.SaveChangesAsync();
        }
    }

    private static async Task AddCategories(AppDbContext db, List<PresetCategory> cats, Guid? parentId)
    {
        foreach (var c in cats)
        {
            var slug = c.Slug ?? CategoryEndpoints.Slugify(c.Name);
            var cat = await db.Categories.FirstOrDefaultAsync(x => x.Slug == slug);
            if (cat is null)
            {
                db.Categories.Add(cat = new Category { Name = c.Name, Slug = slug, ParentId = parentId,
                    SortOrder = (await db.Categories.Where(x => x.ParentId == parentId).MaxAsync(x => (int?)x.SortOrder) ?? -1) + 1 });
                await db.SaveChangesAsync();
            }
            await AddCategories(db, c.Children ?? [], cat.Id);
        }
    }
}
