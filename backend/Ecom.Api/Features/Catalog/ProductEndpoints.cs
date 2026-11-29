using System.ComponentModel.DataAnnotations;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;
using Ecom.Api.Auth;
using Ecom.Api.Common;
using Ecom.Api.Data;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;
using Npgsql;

namespace Ecom.Api.Features.Catalog;

public record VariantRequest(
    Guid? Id, [Required, StringLength(100, MinimumLength = 1)] string Sku, [StringLength(200)] string? Name, JsonObject? Options,
    decimal Price, decimal? CompareAtPrice, int Stock, bool? TrackInventory, int? LowStockThreshold, uint? Version);

public record ProductRequest(
    Guid ProductTypeId, Guid CategoryId, [Required, StringLength(200, MinimumLength = 1)] string Name, [StringLength(200)] string? Slug,
    string? Description, ProductStatus? Status, JsonObject? Attributes, string[]? Images, [StringLength(8)] string? HsnCode, decimal? GstRate,
    List<VariantRequest>? Variants, Guid[]? CollectionIds = null);

public record BulkStatusRequest([Required] Guid[] Ids, [Required] ProductStatus? Status);

public record VariantDto(Guid Id, string Sku, string Name, JsonObject Options, decimal Price, decimal? CompareAtPrice, int Stock,
    bool TrackInventory, int LowStockThreshold, string Availability, uint Version);

public record ProductDetail(Guid Id, Guid ProductTypeId, Guid CategoryId, string Name, string Slug, string Description, ProductStatus Status,
    JsonObject Attributes, string[] Images, string? HsnCode, decimal GstRate, DateTimeOffset CreatedAt, DateTimeOffset UpdatedAt,
    List<VariantDto> Variants, string[] DroppedAttributes, Guid[] CollectionIds);

public record ProductListItem(Guid Id, string Name, string Slug, ProductStatus Status, Guid ProductTypeId, string ProductTypeName,
    Guid CategoryId, string CategoryName, string? Image, int VariantCount, decimal MinPrice, decimal MaxPrice, int TotalStock, DateTimeOffset UpdatedAt);

public static partial class ProductEndpoints
{
    public static void Map(RouteGroupBuilder admin)
    {
        var g = admin.MapGroup("/products");
        var view = Permissions.ProductsView;
        var manage = Permissions.ProductsManage;

        g.MapGet("/", async (string? q, Guid? categoryId, Guid? productTypeId, ProductStatus? status, int? page, int? pageSize, AppDbContext db) =>
        {
            var (pg, size) = Paging.Clamp(page, pageSize);
            var query = db.Products.AsQueryable();
            if (!string.IsNullOrWhiteSpace(q))
            {
                var like = $"%{StoreCatalogEndpoints.EscapeLike(q.Trim())}%";
                query = query.Where(p => EF.Functions.ILike(p.Name, like) || p.Variants.Any(v => EF.Functions.ILike(v.Sku, like)));
            }
            if (categoryId is { } c) query = query.Where(p => p.CategoryId == c);
            if (productTypeId is { } t) query = query.Where(p => p.ProductTypeId == t);
            if (status is { } s) query = query.Where(p => p.Status == s);
            var total = await query.CountAsync();
            var rows = await query.OrderByDescending(p => p.UpdatedAt).ThenBy(p => p.Id).Skip((pg - 1) * size).Take(size)
                .Select(p => new
                {
                    p.Id, p.Name, p.Slug, p.Status, p.ProductTypeId, p.CategoryId, p.Images, p.UpdatedAt,
                    TypeName = db.ProductTypes.Where(x => x.Id == p.ProductTypeId).Select(x => x.Name).First(),
                    CategoryName = db.Categories.Where(x => x.Id == p.CategoryId).Select(x => x.Name).First(),
                    Count = p.Variants.Count, Min = p.Variants.Min(v => (decimal?)v.Price) ?? 0, Max = p.Variants.Max(v => (decimal?)v.Price) ?? 0,
                    Stock = p.Variants.Where(v => v.TrackInventory).Sum(v => (int?)v.Stock) ?? 0,
                }).ToListAsync();
            return new Paged<ProductListItem>(rows.Select(r => new ProductListItem(r.Id, r.Name, r.Slug, r.Status, r.ProductTypeId, r.TypeName,
                r.CategoryId, r.CategoryName, r.Images.FirstOrDefault(), r.Count, r.Min, r.Max, r.Stock, r.UpdatedAt)).ToList(), total, pg, size);
        }).RequireAuthorization(view);

        g.MapGet("/{id:guid}", async (Guid id, AppDbContext db) =>
            await db.Products.Include(p => p.Variants).AsNoTracking().FirstOrDefaultAsync(p => p.Id == id) is { } p
                ? Results.Ok(Detail(p, [], await CollectionIdsOf(db, p.Id))) : Results.NotFound())
            .Produces<ProductDetail>().RequireAuthorization(view);

        g.MapPost("/", async (ProductRequest req, AppDbContext db, IOptions<StoreOptions> store, IOptions<TaxOptions> tax) =>
        {
            var p = new Product();
            var (error, _) = await Apply(p, req, db, store.Value, tax.Value, creating: true);
            if (error is not null) return error;
            db.Products.Add(p);
            var cids = Wanted(req) ?? [];
            return await Save(db, () => Results.Created($"/admin/products/{p.Id}", Detail(p, [], cids)));
        }).Produces<ProductDetail>(StatusCodes.Status201Created).RequireAuthorization(manage);

        g.MapPut("/{id:guid}", async (Guid id, ProductRequest req, AppDbContext db, IOptions<StoreOptions> store, IOptions<TaxOptions> tax) =>
        {
            var p = await db.Products.Include(x => x.Variants).FirstOrDefaultAsync(x => x.Id == id);
            if (p is null) return Results.NotFound();
            var (error, dropped) = await Apply(p, req, db, store.Value, tax.Value, creating: false);
            if (error is not null) return error;
            var cids = Wanted(req) ?? await CollectionIdsOf(db, p.Id);
            return await Save(db, () => Results.Ok(Detail(p, dropped, cids)));
        }).Produces<ProductDetail>().RequireAuthorization(manage);

        g.MapDelete("/{id:guid}", async (Guid id, AppDbContext db) =>
        {
            var p = await db.Products.FindAsync(id);
            if (p is null) return Results.NotFound();
            if (await db.OrderLines.AnyAsync(l => db.ProductVariants.Any(v => v.Id == l.VariantId && v.ProductId == id))) return InUse();
            db.Products.Remove(p);
            try { await db.SaveChangesAsync(); }
            catch (DbUpdateException ex) when (SoldMeanwhile(ex)) { return InUse(); }
            return Results.NoContent();
        }).RequireAuthorization(manage);

        g.MapPost("/bulk-status", async (BulkStatusRequest req, AppDbContext db) =>
        {
            if (req.Ids.Length == 0) return Problems.Invalid("ids", "Pick at least one product");
            var now = DateTimeOffset.UtcNow;
            var n = await db.Products.Where(p => req.Ids.Contains(p.Id)).ExecuteUpdateAsync(s => s.SetProperty(p => p.Status, req.Status!.Value).SetProperty(p => p.UpdatedAt, now));
            return Results.Ok(new { updated = n });
        }).RequireAuthorization(manage);
    }

    private static IResult InUse() => Problems.Conflict("in_use", "This product has orders. Archive it instead of deleting it.");

    /// <summary>An order line for the variant committed between the in_use check and the DELETE (FK_OrderLines_ProductVariants_VariantId is Restrict).</summary>
    private static bool SoldMeanwhile(DbUpdateException ex) =>
        ex.InnerException is PostgresException { SqlState: PostgresErrorCodes.ForeignKeyViolation, ConstraintName: { } c } && c.Contains("OrderLines");

    private static async Task<IResult> Save(AppDbContext db, Func<IResult> ok)
    {
        try { await db.SaveChangesAsync(); }
        catch (DbUpdateConcurrencyException) { return Problems.Conflict("concurrency", "This product was changed by someone else. Reload and try again."); }
        catch (DbUpdateException ex) when (SoldMeanwhile(ex)) { return Problems.Conflict("in_use", "A removed variant has orders. Keep it, or archive the product."); }
        // a collection deleted between the existence check and the INSERT
        catch (DbUpdateException ex) when (ex.InnerException is PostgresException { SqlState: PostgresErrorCodes.ForeignKeyViolation, ConstraintName: { } c } && c.Contains("CollectionId"))
        { return Problems.Invalid("collectionIds", "Unknown collection id"); }
        return ok();
    }

    /// <summary>Validates <paramref name="req"/> and copies it onto the product (and its variant list). Returns an error result, or the dropped attribute keys.</summary>
    private static async Task<(IResult? Error, string[] Dropped)> Apply(Product p, ProductRequest req, AppDbContext db, StoreOptions store, TaxOptions tax, bool creating)
    {
        var errors = new Dictionary<string, List<string>>();
        void Err(string field, string msg) { if (!errors.TryGetValue(field, out var l)) errors[field] = l = []; l.Add(msg); }

        var name = req.Name?.Trim() ?? "";
        if (name.Length == 0) Err("name", "Name is required");
        var slug = string.IsNullOrWhiteSpace(req.Slug) ? (creating ? CategoryEndpoints.Slugify(name) : p.Slug) : CategoryEndpoints.Slugify(req.Slug);
        if (slug.Length == 0) Err("slug", "Slug needs at least one letter or digit");

        var type = await db.ProductTypes.Include(t => t.Attributes).AsNoTracking().FirstOrDefaultAsync(t => t.Id == req.ProductTypeId);
        if (type is null) Err("productTypeId", "Product type does not exist");
        if (!await db.Categories.AnyAsync(c => c.Id == req.CategoryId)) Err("categoryId", "Category does not exist");

        // attributes; a changed type drops the values the new type has no key for
        var attrs = new JsonObject();
        foreach (var (k, v) in req.Attributes ?? []) if (v is not null) attrs[k] = v.DeepClone();
        var dropped = Array.Empty<string>();
        if (type is not null)
        {
            if (!creating && p.ProductTypeId != type.Id)
            {
                dropped = attrs.Select(a => a.Key).Where(k => type.Attributes.All(d => d.Key != k)).ToArray();
                foreach (var k in dropped) attrs.Remove(k);
            }
            foreach (var e in AttributeValidator.Validate(attrs, type.Attributes)) Err("attributes", e);
        }

        // GST (spec 7.7): required when the store has a GSTIN, otherwise optional and the rate defaults to 0
        var hsn = string.IsNullOrWhiteSpace(req.HsnCode) ? null : req.HsnCode.Trim();
        var registered = !string.IsNullOrWhiteSpace(store.Gstin);
        if (hsn is null && registered) Err("hsnCode", "HSN code is required for a GST-registered store");
        else if (hsn is not null && !HsnPattern().IsMatch(hsn)) Err("hsnCode", "HSN code must be 4 to 8 digits");
        if (req.GstRate is null && registered) Err("gstRate", "GST rate is required for a GST-registered store");
        var gst = req.GstRate ?? 0m;
        if (!tax.GstRates.Contains(gst)) Err("gstRate", $"GST rate must be one of {string.Join(", ", tax.GstRates)}");

        var images = (req.Images ?? []).Where(i => !string.IsNullOrWhiteSpace(i)).Select(i => i.Trim()).ToArray();
        if (images.Length > 20 || images.Any(i => i.Length > 2000 || !Uri.TryCreate(i, UriKind.Absolute, out var u) || u.Scheme is not ("http" or "https")))
            Err("images", "Images must be at most 20 http(s) URLs");

        // variants
        var vreqs = req.Variants ?? [];
        if (vreqs.Count == 0) Err("variants", "A product needs at least one variant");
        var seen = new HashSet<string>();
        for (var i = 0; i < vreqs.Count; i++)
        {
            var v = vreqs[i];
            var at = $"variants[{i}]";
            if (string.IsNullOrWhiteSpace(v.Sku)) Err($"{at}.sku", "Every variant needs a SKU");
            else if (!seen.Add(v.Sku.Trim())) Err($"{at}.sku", "SKUs must be unique within the product");
            if (v.Price < 0 || v.Price > MaxMoney) Err($"{at}.price", "Price must be between 0 and 9999999999.99");
            if (v.CompareAtPrice is < 0 or > MaxMoney) Err($"{at}.compareAtPrice", "Compare-at price must be between 0 and 9999999999.99");
            if (v.Stock < 0) Err($"{at}.stock", "Stock cannot be negative");
            if (v.LowStockThreshold is < 0) Err($"{at}.lowStockThreshold", "Low-stock threshold cannot be negative");
            if (v.Options?.Any(o => o.Value is not JsonValue jv || !jv.TryGetValue<string>(out _)) == true) Err($"{at}.options", "Variant options must be text values");
            if (v.Id is not null && p.Variants.All(x => x.Id != v.Id)) Err($"{at}.id", "Unknown variant id");
            else if (v.Id is not null && v.Version is null) Err($"{at}.version", "Send the version you read with each existing variant");
        }
        var wanted = Wanted(req);
        if (wanted is not null && await db.Collections.CountAsync(c => wanted.Contains(c.Id)) != wanted.Length) Err("collectionIds", "Unknown collection id");
        if (errors.Count > 0) return (Results.ValidationProblem(errors.ToDictionary(e => e.Key, e => e.Value.ToArray())), []);

        // friendly duplicate checks (the unique indexes still catch races via DuplicateKey)
        if (await db.Products.AnyAsync(x => x.Slug == slug && x.Id != p.Id)) return (Problems.Duplicate("slug", "This slug is already in use"), []);
        var skus = vreqs.Select(v => v.Sku.Trim()).ToList();
        var keepIds = vreqs.Where(v => v.Id is not null).Select(v => v.Id!.Value).ToList();
        var ownIds = p.Variants.Select(x => x.Id).ToList(); // this product's own variants (kept or being removed) cannot conflict
        if (await db.ProductVariants.AnyAsync(v => skus.Contains(v.Sku) && !ownIds.Contains(v.Id)))
            return (Problems.Duplicate("sku", "This SKU is already in use"), []);

        // stale check: an existing variant must carry the version it was read at
        foreach (var vr in vreqs.Where(v => v.Id is not null))
        {
            var existing = p.Variants.First(x => x.Id == vr.Id);
            if (existing.Version != vr.Version) return (Problems.Conflict("concurrency", "Stock or price changed since you loaded this product. Reload and try again."), []);
            db.Entry(existing).Property(x => x.Version).OriginalValue = vr.Version!.Value; // the UPDATE re-checks xmin against races
        }

        p.ProductTypeId = req.ProductTypeId; p.CategoryId = req.CategoryId; p.Name = name; p.Slug = slug;
        p.Description = DescriptionSanitizer.Clean(req.Description ?? "");
        p.Status = req.Status ?? (creating ? ProductStatus.Draft : p.Status);
        p.Attributes = attrs; p.Images = images; p.HsnCode = hsn; p.GstRate = gst; p.UpdatedAt = DateTimeOffset.UtcNow;

        var goneIds = p.Variants.Where(x => !keepIds.Contains(x.Id)).Select(x => x.Id).ToList();
        if (!creating && goneIds.Count > 0 && await db.OrderLines.AnyAsync(l => goneIds.Contains(l.VariantId)))
            return (Problems.Conflict("in_use", "A removed variant has orders. Keep it, or archive the product."), []);
        foreach (var gone in p.Variants.Where(x => !keepIds.Contains(x.Id)).ToList())
        {
            p.Variants.Remove(gone);
            if (!creating) db.ProductVariants.Remove(gone);
        }
        for (var i = 0; i < vreqs.Count; i++)
        {
            var vr = vreqs[i];
            var v = vr.Id is null ? new ProductVariant { ProductId = p.Id } : p.Variants.First(x => x.Id == vr.Id);
            v.Sku = vr.Sku.Trim(); v.Name = vr.Name?.Trim() ?? ""; v.Options = (JsonObject?)vr.Options?.DeepClone() ?? new JsonObject();
            v.Price = Money(vr.Price); v.CompareAtPrice = vr.CompareAtPrice is { } c ? Money(c) : null;
            v.Stock = vr.Stock; v.TrackInventory = vr.TrackInventory ?? true; v.LowStockThreshold = vr.LowStockThreshold ?? 5; v.SortOrder = i;
            if (vr.Id is null) p.Variants.Add(v);
        }
        if (wanted is not null) await SyncCollections(p.Id, wanted, db);
        return (null, dropped);
    }

    /// <summary>The requested collection ids (distinct, ordered), or null when the request leaves memberships alone.</summary>
    private static Guid[]? Wanted(ProductRequest req) => req.CollectionIds?.Distinct().Order().ToArray();

    private static async Task<Guid[]> CollectionIdsOf(AppDbContext db, Guid productId) =>
        await db.CollectionProducts.Where(x => x.ProductId == productId).Select(x => x.CollectionId).OrderBy(x => x).ToArrayAsync();

    /// <summary>Makes the product a member of exactly <paramref name="wanted"/>; new memberships go to the end of each collection.</summary>
    private static async Task SyncCollections(Guid productId, Guid[] wanted, AppDbContext db)
    {
        var current = await db.CollectionProducts.Where(x => x.ProductId == productId).ToListAsync();
        db.CollectionProducts.RemoveRange(current.Where(x => !wanted.Contains(x.CollectionId)));
        foreach (var cid in wanted.Where(w => current.All(x => x.CollectionId != w)))
        {
            // ponytail: max+1 is unguarded, so two concurrent adds to one collection can tie on SortOrder (harmless: order within the tie is then by product id); lock or retry if exact order ever matters.
            var max = await db.CollectionProducts.Where(x => x.CollectionId == cid).MaxAsync(x => (int?)x.SortOrder) ?? -1;
            db.CollectionProducts.Add(new CollectionProduct { CollectionId = cid, ProductId = productId, SortOrder = max + 1 });
        }
    }

    private const decimal MaxMoney = 9_999_999_999.99m;

    private static decimal Money(decimal x) => Math.Round(x, 2, MidpointRounding.AwayFromZero);

    private static ProductDetail Detail(Product p, string[] dropped, Guid[] collectionIds) => new(p.Id, p.ProductTypeId, p.CategoryId, p.Name, p.Slug, p.Description, p.Status,
        p.Attributes, p.Images, p.HsnCode, p.GstRate, p.CreatedAt, p.UpdatedAt,
        p.Variants.OrderBy(v => v.SortOrder).Select(v => new VariantDto(v.Id, v.Sku, v.Name, v.Options, v.Price, v.CompareAtPrice, v.Stock,
            v.TrackInventory, v.LowStockThreshold, StockRules.Availability(v), v.Version)).ToList(), dropped, collectionIds);

    [GeneratedRegex("^[0-9]{4,8}$")]
    private static partial Regex HsnPattern();
}
