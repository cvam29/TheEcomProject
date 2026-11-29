using System.ComponentModel.DataAnnotations;
using Ecom.Api.Auth;
using Ecom.Api.Common;
using Ecom.Api.Data;
using Microsoft.EntityFrameworkCore;

namespace Ecom.Api.Features.Catalog;

public record CollectionRequest(
    [Required, StringLength(200, MinimumLength = 1)] string Name, [StringLength(200)] string? Slug,
    [StringLength(2000)] string? Description, [StringLength(2000)] string? ImageUrl, bool? IsActive);
public record CollectionProductsRequest([Required] Guid[] ProductIds);
public record CollectionListItem(Guid Id, string Name, string Slug, int ProductCount, bool IsActive);
public record CollectionProductItem(Guid Id, string Name, string Slug, ProductStatus Status, string? Image, int SortOrder);
public record CollectionDetail(Guid Id, string Name, string Slug, string? Description, string? ImageUrl, bool IsActive, List<CollectionProductItem> Products);

public static class CollectionEndpoints
{
    public static void Map(RouteGroupBuilder admin)
    {
        var g = admin.MapGroup("/collections");
        var view = Permissions.ProductsView;
        var manage = Permissions.ProductsManage;

        g.MapGet("/", async (AppDbContext db) =>
            await db.Collections.OrderBy(c => c.Name).ThenBy(c => c.Id)
                .Select(c => new CollectionListItem(c.Id, c.Name, c.Slug, c.Products.Count, c.IsActive)).ToListAsync())
            .RequireAuthorization(view);

        g.MapGet("/{id:guid}", async (Guid id, AppDbContext db) =>
            await Load(db, id) is { } d ? Results.Ok(d) : Results.NotFound())
            .Produces<CollectionDetail>().RequireAuthorization(view);

        g.MapPost("/", async (CollectionRequest req, AppDbContext db) =>
        {
            if (string.IsNullOrWhiteSpace(req.Name)) return Problems.Invalid("name", "Name is required");
            var slug = CategoryEndpoints.Slugify(string.IsNullOrWhiteSpace(req.Slug) ? req.Name : req.Slug);
            if (slug.Length == 0) return Problems.Invalid("slug", "Slug needs at least one letter or digit");
            if (slug.Length > 200) return Problems.Invalid("slug", "Slug is at most 200 characters");
            if (await db.Collections.AnyAsync(c => c.Slug == slug)) return Problems.Duplicate("slug", "This slug is already in use");
            var c = new Collection
            {
                Name = req.Name.Trim(), Slug = slug, Description = req.Description, ImageUrl = req.ImageUrl, IsActive = req.IsActive ?? true,
            };
            db.Collections.Add(c);
            await db.SaveChangesAsync();
            return Results.Created($"/admin/collections/{c.Id}", await Load(db, c.Id));
        }).Produces<CollectionDetail>(StatusCodes.Status201Created).RequireAuthorization(manage);

        g.MapPut("/{id:guid}", async (Guid id, CollectionRequest req, AppDbContext db) =>
        {
            var c = await db.Collections.FindAsync(id);
            if (c is null) return Results.NotFound();
            if (string.IsNullOrWhiteSpace(req.Name)) return Problems.Invalid("name", "Name is required");
            var slug = string.IsNullOrWhiteSpace(req.Slug) ? c.Slug : CategoryEndpoints.Slugify(req.Slug);
            if (slug.Length == 0) return Problems.Invalid("slug", "Slug needs at least one letter or digit");
            if (slug.Length > 200) return Problems.Invalid("slug", "Slug is at most 200 characters");
            if (await db.Collections.AnyAsync(x => x.Slug == slug && x.Id != id)) return Problems.Duplicate("slug", "This slug is already in use");
            c.Name = req.Name.Trim(); c.Slug = slug; c.Description = req.Description; c.ImageUrl = req.ImageUrl; c.IsActive = req.IsActive ?? c.IsActive;
            await db.SaveChangesAsync();
            return Results.Ok(await Load(db, id));
        }).Produces<CollectionDetail>().RequireAuthorization(manage);

        // memberships cascade; the products themselves are untouched
        g.MapDelete("/{id:guid}", async (Guid id, AppDbContext db) =>
        {
            var c = await db.Collections.FindAsync(id);
            if (c is null) return Results.NotFound();
            db.Collections.Remove(c);
            await db.SaveChangesAsync();
            return Results.NoContent();
        }).RequireAuthorization(manage);

        // Full ordered replace: SortOrder = position in productIds.
        g.MapPut("/{id:guid}/products", async (Guid id, CollectionProductsRequest req, AppDbContext db) =>
        {
            if (!await db.Collections.AnyAsync(c => c.Id == id)) return Results.NotFound();
            var ids = req.ProductIds;
            if (ids.Distinct().Count() != ids.Length) return Problems.Invalid("productIds", "Each product can appear once");
            if (await db.Products.CountAsync(p => ids.Contains(p.Id)) != ids.Length) return Problems.Invalid("productIds", "Unknown product id");
            var rows = await db.CollectionProducts.Where(x => x.CollectionId == id).ToDictionaryAsync(x => x.ProductId);
            db.CollectionProducts.RemoveRange(rows.Values.Where(x => !ids.Contains(x.ProductId)));
            for (var i = 0; i < ids.Length; i++)
            {
                if (rows.TryGetValue(ids[i], out var row)) row.SortOrder = i;
                else db.CollectionProducts.Add(new CollectionProduct { CollectionId = id, ProductId = ids[i], SortOrder = i });
            }
            await db.SaveChangesAsync();
            return Results.Ok(await Load(db, id));
        }).Produces<CollectionDetail>().RequireAuthorization(manage);
    }

    private static async Task<CollectionDetail?> Load(AppDbContext db, Guid id)
    {
        var c = await db.Collections.AsNoTracking().FirstOrDefaultAsync(x => x.Id == id);
        if (c is null) return null;
        var items = await db.CollectionProducts.Where(cp => cp.CollectionId == id).OrderBy(cp => cp.SortOrder)
            .Join(db.Products, cp => cp.ProductId, p => p.Id, (cp, p) => new { p.Id, p.Name, p.Slug, p.Status, p.Images, cp.SortOrder }).ToListAsync();
        return new CollectionDetail(c.Id, c.Name, c.Slug, c.Description, c.ImageUrl, c.IsActive,
            items.OrderBy(i => i.SortOrder).Select(i => new CollectionProductItem(i.Id, i.Name, i.Slug, i.Status, i.Images.FirstOrDefault(), i.SortOrder)).ToList());
    }
}
