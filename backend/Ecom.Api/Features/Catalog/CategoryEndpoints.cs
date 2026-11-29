using System.ComponentModel.DataAnnotations;
using System.Text.RegularExpressions;
using Ecom.Api.Auth;
using Ecom.Api.Common;
using Ecom.Api.Data;
using Microsoft.EntityFrameworkCore;

namespace Ecom.Api.Features.Catalog;

public record CategoryRequest(
    [Required, StringLength(200, MinimumLength = 1)] string Name, string? Slug, Guid? ParentId,
    [StringLength(2000)] string? Description, [StringLength(2000)] string? ImageUrl, bool? IsActive);
public record CategoryNode(Guid Id, Guid? ParentId, string Name, string Slug, string? Description, string? ImageUrl,
    int SortOrder, bool IsActive, List<CategoryNode> Children);
public record IdsRequest([Required] Guid[] Ids);

public static partial class CategoryEndpoints
{
    public static void Map(RouteGroupBuilder admin)
    {
        var g = admin.MapGroup("/categories");
        var manage = Permissions.CategoriesManage;

        g.MapGet("/", async (AppDbContext db) =>
        {
            var all = await db.Categories.OrderBy(c => c.SortOrder).ThenBy(c => c.Name).ToListAsync();
            var nodes = all.ToDictionary(c => c.Id, Node);
            foreach (var c in all.Where(c => c.ParentId is not null)) nodes[c.ParentId!.Value].Children.Add(nodes[c.Id]);
            return all.Where(c => c.ParentId is null).Select(c => nodes[c.Id]).ToList();
        }).RequireAuthorization(Permissions.AnyOf(Permissions.CategoriesView, Permissions.ProductsView));

        g.MapPost("/", async (CategoryRequest req, AppDbContext db) =>
        {
            var slug = Slugify(string.IsNullOrWhiteSpace(req.Slug) ? req.Name : req.Slug);
            if (slug.Length == 0) return Problems.Invalid("slug", "Slug needs at least one letter or digit");
            if (req.ParentId is { } p && !await db.Categories.AnyAsync(c => c.Id == p)) return Problems.Invalid("parentId", "Parent category does not exist");
            if (await db.Categories.AnyAsync(c => c.Slug == slug)) return Problems.Duplicate("slug", "This slug is already in use");
            var max = await db.Categories.Where(c => c.ParentId == req.ParentId).MaxAsync(c => (int?)c.SortOrder) ?? -1;
            var cat = new Category
            {
                Name = req.Name.Trim(), Slug = slug, ParentId = req.ParentId, Description = req.Description, ImageUrl = req.ImageUrl,
                IsActive = req.IsActive ?? true, SortOrder = max + 1,
            };
            db.Categories.Add(cat);
            await db.SaveChangesAsync();
            return Results.Created($"/admin/categories/{cat.Id}", Node(cat));
        }).RequireAuthorization(manage);

        g.MapPut("/{id:guid}", async (Guid id, CategoryRequest req, AppDbContext db) =>
        {
            var cat = await db.Categories.FindAsync(id);
            if (cat is null) return Results.NotFound();
            var slug = string.IsNullOrWhiteSpace(req.Slug) ? cat.Slug : Slugify(req.Slug);
            if (slug.Length == 0) return Problems.Invalid("slug", "Slug needs at least one letter or digit");
            if (req.ParentId is { } p)
            {
                if (!await db.Categories.AnyAsync(c => c.Id == p)) return Problems.Invalid("parentId", "Parent category does not exist");
                // no cycles: walk up from the new parent
                for (Guid? cur = p; cur is not null; cur = (await db.Categories.FindAsync(cur))?.ParentId)
                    if (cur == id) return Problems.Invalid("parentId", "A category cannot be its own ancestor");
            }
            if (await db.Categories.AnyAsync(c => c.Slug == slug && c.Id != id)) return Problems.Duplicate("slug", "This slug is already in use");
            cat.Name = req.Name.Trim(); cat.Slug = slug; cat.ParentId = req.ParentId;
            cat.Description = req.Description; cat.ImageUrl = req.ImageUrl; cat.IsActive = req.IsActive ?? cat.IsActive;
            await db.SaveChangesAsync();
            return Results.Ok(Node(cat));
        }).RequireAuthorization(manage);

        g.MapDelete("/{id:guid}", async (Guid id, AppDbContext db) =>
        {
            var cat = await db.Categories.FindAsync(id);
            if (cat is null) return Results.NotFound();
            if (await db.Categories.AnyAsync(c => c.ParentId == id)) return Problems.Conflict("in_use", "This category has sub-categories");
            // M3 adds: and not while products use it.
            db.Categories.Remove(cat);
            await db.SaveChangesAsync();
            return Results.NoContent();
        }).RequireAuthorization(manage);

        // SortOrder = position in ids. ponytail: keeping ids within one parent is the caller's job.
        g.MapPost("/reorder", async (IdsRequest req, AppDbContext db) =>
        {
            var cats = await db.Categories.Where(c => req.Ids.Contains(c.Id)).ToDictionaryAsync(c => c.Id);
            if (cats.Count != req.Ids.Distinct().Count()) return Problems.Invalid("ids", "Unknown category id");
            for (var i = 0; i < req.Ids.Length; i++) cats[req.Ids[i]].SortOrder = i;
            await db.SaveChangesAsync();
            return Results.NoContent();
        }).RequireAuthorization(manage);
    }

    private static CategoryNode Node(Category c) =>
        new(c.Id, c.ParentId, c.Name, c.Slug, c.Description, c.ImageUrl, c.SortOrder, c.IsActive, []);

    public static string Slugify(string s) => NonSlug().Replace(s.ToLowerInvariant(), "-").Trim('-');

    [GeneratedRegex("[^a-z0-9]+")]
    private static partial Regex NonSlug();
}
