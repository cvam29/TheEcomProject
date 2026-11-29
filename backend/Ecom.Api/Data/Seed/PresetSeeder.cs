using System.Reflection;
using System.Text.Json;
using Ecom.Api.Features.Catalog;
using Microsoft.EntityFrameworkCore;

namespace Ecom.Api.Data.Seed;

/// <summary>
/// Seeds a vertical preset (<c>Seed:Preset</c> = supplements|cars|kitchen) from an embedded JSON resource.
/// Idempotent: keyed by type name, attribute key (within the type) and category slug; existing rows are left alone.
/// </summary>
public static class PresetSeeder
{
    private record PresetFile(List<PresetType>? ProductTypes, List<PresetCategory>? Categories);
    private record PresetType(string Name, List<AttributeDefinition>? Attributes);
    private record PresetCategory(string Name, string? Slug, List<PresetCategory>? Children);

    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    public static async Task RunAsync(AppDbContext db, string preset)
    {
        var resource = $"Presets.{preset}.json";
        await using var stream = typeof(PresetSeeder).Assembly.GetManifestResourceStream(resource)
            ?? throw new InvalidOperationException($"Unknown Seed:Preset '{preset}' (expected supplements, cars or kitchen)");
        var file = await JsonSerializer.DeserializeAsync<PresetFile>(stream, Json) ?? new(null, null);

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
