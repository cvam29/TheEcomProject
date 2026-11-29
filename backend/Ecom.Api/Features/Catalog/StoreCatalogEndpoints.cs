using System.Text.Json.Nodes;
using Ecom.Api.Common;
using Ecom.Api.Data;
using Microsoft.EntityFrameworkCore;

namespace Ecom.Api.Features.Catalog;

public record StoreCategory(Guid Id, string Name, string Slug, string? Description, string? ImageUrl, List<StoreCategory> Children);
public record StoreCollection(string Name, string Slug, string? Description, string? ImageUrl);
public record StoreAttributeDef(string Key, string Label, AttributeKind Kind, string[] Options);
public record StoreProductItem(Guid Id, string Slug, string Name, string? Image, decimal? PriceFrom, decimal? CompareAtPrice, string Availability, JsonObject Attributes, int VariantCount,
    JsonObject Options);
public record StoreAttributeValue(string Key, string Label, JsonNode? Value);
public record StoreVariant(Guid Id, string Name, JsonObject Options, decimal Price, decimal? CompareAtPrice, string Availability);
public record StoreCategoryRef(string Name, string Slug);
public record StoreProductDetail(Guid Id, string Slug, string Name, string Description, string[] Images, string ProductType, StoreCategoryRef Category,
    List<StoreAttributeValue> Attributes, List<StoreVariant> Variants);

/// <summary>Public catalog (anonymous apart from the API key). Only Active products, and only public attributes, ever leave here.</summary>
public static class StoreCatalogEndpoints
{
    private static readonly string[] Sorts = ["newest", "price_asc", "price_desc", "name"];

    public static void Map(WebApplication app)
    {
        var g = app.MapGroup("/store");

        g.MapGet("/categories", async (AppDbContext db) =>
        {
            var all = await db.Categories.AsNoTracking().Where(c => c.IsActive).OrderBy(c => c.SortOrder).ThenBy(c => c.Name).ToListAsync();
            var nodes = all.ToDictionary(c => c.Id, c => new StoreCategory(c.Id, c.Name, c.Slug, c.Description, c.ImageUrl, []));
            // a child of an inactive parent is not reachable, so it is skipped with it
            foreach (var c in all.Where(c => c.ParentId is { } p && nodes.ContainsKey(p))) nodes[c.ParentId!.Value].Children.Add(nodes[c.Id]);
            return all.Where(c => c.ParentId is null).Select(c => nodes[c.Id]).ToList();
        });

        g.MapGet("/collections", async (AppDbContext db) =>
            await db.Collections.AsNoTracking().Where(c => c.IsActive).OrderBy(c => c.Name).ThenBy(c => c.Id)
                .Select(c => new StoreCollection(c.Name, c.Slug, c.Description, c.ImageUrl)).ToListAsync());

        g.MapGet("/attributes", async (string? productType, AppDbContext db) =>
        {
            var types = await LoadTypes(db);
            if (productType is not null && !types.Any(t => Same(t.Name, productType))) return Results.NotFound();
            return Results.Ok(Merge(types, productType).Select(d => new StoreAttributeDef(d.Key, d.Label, d.Kind, d.Options)).ToList());
        });

        g.MapGet("/products", async (HttpRequest http, string? category, string? collection, string? productType, string? q, decimal? minPrice, decimal? maxPrice,
            string? sort, int? page, int? pageSize, AppDbContext db) =>
        {
            if (sort is not null && !Sorts.Contains(sort)) return Problems.Invalid("sort", $"Sort must be one of {string.Join(", ", Sorts)}");
            // The query collection merges keys case-insensitively, so look at the raw names: attr[Fuel] and attr[fuel] together are ambiguous.
            var rawAttrNames = (http.QueryString.Value ?? "").TrimStart('?').Split('&', StringSplitOptions.RemoveEmptyEntries)
                .Select(kv => Uri.UnescapeDataString(kv.Split('=')[0].Replace('+', ' ')))
                .Where(n => n.StartsWith("attr[", StringComparison.OrdinalIgnoreCase)).Distinct().ToList();
            if (rawAttrNames.Count != rawAttrNames.Distinct(StringComparer.OrdinalIgnoreCase).Count())
                return Problems.Invalid("attr", "Attribute keys must not differ only by case");
            var attrs = new Dictionary<string, string[]>();
            foreach (var (name, values) in http.Query.Where(kv => kv.Key.StartsWith("attr[", StringComparison.OrdinalIgnoreCase)))
            {
                if (!name.EndsWith(']') || name.Length <= 6) return Problems.Invalid("attr", "Use attr[key]=value");
                attrs[name[5..^1]] = values.Where(v => v is not null).ToArray()!;
            }

            var types = await LoadTypes(db);
            IQueryable<Product> query = db.Products.AsNoTracking().Where(p => p.Status == ProductStatus.Active);

            var filtered = AttributeFilter.Apply(query, attrs, Merge(types, productType));
            if (!filtered.IsOk) return Problems.Invalid("attr", filtered.Error!);
            query = filtered.Value!;

            if (productType is not null)
            {
                var tid = types.FirstOrDefault(t => Same(t.Name, productType))?.Id;
                query = tid is { } t ? query.Where(p => p.ProductTypeId == t) : query.Where(_ => false);
            }
            if (category is not null)
            {
                var ids = await CategoryAndDescendants(db, category);
                query = query.Where(p => ids.Contains(p.CategoryId));
            }
            Guid? collId = null;
            if (collection is not null)
            {
                collId = await db.Collections.Where(c => c.Slug == collection && c.IsActive).Select(c => (Guid?)c.Id).FirstOrDefaultAsync();
                var cid = collId ?? Guid.Empty;
                query = query.Where(p => db.CollectionProducts.Any(cp => cp.CollectionId == cid && cp.ProductId == p.Id));
            }
            if (!string.IsNullOrWhiteSpace(q)) { var like = $"%{EscapeLike(q.Trim())}%"; query = query.Where(p => EF.Functions.ILike(p.Name, like)); }
            if (minPrice is { } lo) query = query.Where(p => p.Variants.Min(v => (decimal?)v.Price) >= lo);
            if (maxPrice is { } hi) query = query.Where(p => p.Variants.Min(v => (decimal?)v.Price) <= hi);

            var (pg, size) = Paging.Clamp(page, pageSize);
            var total = await query.CountAsync();
            IOrderedQueryable<Product> ordered = (sort, collId) switch
            {
                ("price_asc", _) => query.OrderBy(p => p.Variants.Min(v => (decimal?)v.Price)),
                ("price_desc", _) => query.OrderByDescending(p => p.Variants.Min(v => (decimal?)v.Price)),
                ("name", _) => query.OrderBy(p => p.Name),
                (null, { } c) => query.OrderBy(p => db.CollectionProducts.Where(cp => cp.CollectionId == c && cp.ProductId == p.Id).Select(cp => cp.SortOrder).First()),
                _ => query.OrderByDescending(p => p.CreatedAt),
            };
            var rows = await ordered.ThenBy(p => p.Id).Skip((pg - 1) * size).Take(size).Include(p => p.Variants).ToListAsync();

            var publicKeys = types.ToDictionary(t => t.Id, t => t.Attributes.Where(a => a.IsPublic).Select(a => a.Key).ToHashSet());
            return Results.Ok(new Paged<StoreProductItem>(rows.Select(p =>
            {
                // Options are the cheapest variant's (the one priceFrom comes from), so a card can show its flavour colour.
                var cheapest = p.Variants.OrderBy(v => v.Price).ThenBy(v => v.SortOrder).FirstOrDefault();
                return new StoreProductItem(p.Id, p.Slug, p.Name, p.Images.FirstOrDefault(), cheapest?.Price, cheapest?.CompareAtPrice,
                    Availability(p.Variants), PublicOnly(p, publicKeys), p.Variants.Count, cheapest?.Options.DeepClone().AsObject() ?? []);
            }).ToList(), total, pg, size));
        }).Produces<Paged<StoreProductItem>>();

        g.MapGet("/products/{slug}", async (string slug, AppDbContext db) =>
        {
            var p = await db.Products.AsNoTracking().Include(x => x.Variants).FirstOrDefaultAsync(x => x.Slug == slug && x.Status == ProductStatus.Active);
            if (p is null) return Results.NotFound();
            var type = await db.ProductTypes.AsNoTracking().Include(t => t.Attributes).FirstAsync(t => t.Id == p.ProductTypeId);
            var cat = await db.Categories.AsNoTracking().FirstAsync(c => c.Id == p.CategoryId);
            var attributes = type.Attributes.Where(a => a.IsPublic && p.Attributes.ContainsKey(a.Key)).OrderBy(a => a.SortOrder)
                .Select(a => new StoreAttributeValue(a.Key, a.Label, p.Attributes[a.Key]?.DeepClone())).ToList();
            return Results.Ok(new StoreProductDetail(p.Id, p.Slug, p.Name, p.Description, p.Images, type.Name, new(cat.Name, cat.Slug), attributes,
                p.Variants.OrderBy(v => v.SortOrder).Select(v => new StoreVariant(v.Id, v.Name, v.Options, v.Price, v.CompareAtPrice, StockRules.Availability(v))).ToList()));
        });
    }

    // ponytail: product types and their attributes are read on every request (tiny tables); cache them if the catalog API gets hot.
    private static Task<List<ProductType>> LoadTypes(AppDbContext db) => db.ProductTypes.AsNoTracking().Include(t => t.Attributes).ToListAsync();

    private static bool Same(string a, string b) => string.Equals(a, b, StringComparison.OrdinalIgnoreCase);

    /// <summary>
    /// Public, filterable definitions of one type (<paramref name="typeName"/>) or of all types merged by key: the first label wins
    /// (types by name, attributes by order), Select options are unioned, and a key is dropped on a kind conflict or when ANY type
    /// keeps it private (so a private value can never be probed through a filter on a same-named public key).
    /// </summary>
    internal static List<AttributeDefinition> Merge(IEnumerable<ProductType> types, string? typeName) =>
        types.Where(t => typeName is null || Same(t.Name, typeName)).OrderBy(t => t.Name, StringComparer.OrdinalIgnoreCase)
            .SelectMany(t => t.Attributes.OrderBy(a => a.SortOrder)).GroupBy(a => a.Key)
            .Where(g => g.All(a => a.IsPublic) && g.Any(a => a.IsFilterable))
            .Select(g => g.Where(a => a.IsFilterable).ToList())
            .Where(g => g.Select(a => a.Kind).Distinct().Count() == 1)
            .Select(g => new AttributeDefinition
            {
                Key = g[0].Key, Label = g[0].Label, Kind = g[0].Kind, IsFilterable = true,
                Options = g[0].Kind == AttributeKind.Select ? g.SelectMany(a => a.Options).Distinct().ToArray() : [],
            }).ToList();

    private static async Task<List<Guid>> CategoryAndDescendants(AppDbContext db, string slug)
    {
        var all = await db.Categories.AsNoTracking().Where(c => c.IsActive).Select(c => new { c.Id, c.ParentId, c.Slug }).ToListAsync();
        var root = all.FirstOrDefault(c => c.Slug == slug);
        if (root is null) return [];
        var ids = new List<Guid> { root.Id };
        for (var i = 0; i < ids.Count; i++) ids.AddRange(all.Where(c => c.ParentId == ids[i]).Select(c => c.Id));
        return ids;
    }

    private static string Availability(IEnumerable<ProductVariant> variants)
    {
        var a = variants.Select(StockRules.Availability).ToList();
        return a.Contains("InStock") ? "InStock" : a.Contains("Low") ? "Low" : "OutOfStock";
    }

    private static JsonObject PublicOnly(Product p, Dictionary<Guid, HashSet<string>> publicKeys)
    {
        var keys = publicKeys.GetValueOrDefault(p.ProductTypeId) ?? [];
        var o = new JsonObject();
        foreach (var (k, v) in p.Attributes) if (keys.Contains(k)) o[k] = v?.DeepClone();
        return o;
    }

    /// <summary>Escapes LIKE wildcards so user text is matched literally.</summary>
    internal static string EscapeLike(string s) => s.Replace("\\", "\\\\").Replace("%", "\\%").Replace("_", "\\_");
}
