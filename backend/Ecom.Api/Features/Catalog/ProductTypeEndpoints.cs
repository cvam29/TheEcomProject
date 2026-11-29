using System.ComponentModel.DataAnnotations;
using Ecom.Api.Auth;
using Ecom.Api.Common;
using Ecom.Api.Data;
using Microsoft.EntityFrameworkCore;

namespace Ecom.Api.Features.Catalog;

public record TypeRequest([Required, StringLength(100, MinimumLength = 1)] string Name);
public record TypeSummary(Guid Id, string Name, int AttributeCount, int ProductCount);
public record AttributeRequest(
    [Required, StringLength(50), RegularExpression("^[a-z][a-z0-9_]*$", ErrorMessage = "Use lowercase letters, digits and underscores, starting with a letter")] string Key,
    [Required, StringLength(100, MinimumLength = 1)] string Label,
    AttributeKind Kind, string[]? Options, bool IsFilterable, bool? IsPublic);
public record AttributeDto(Guid Id, string Key, string Label, AttributeKind Kind, string[] Options, bool IsFilterable, bool IsPublic, int SortOrder);
public record TypeDetail(Guid Id, string Name, List<AttributeDto> Attributes);

public static class ProductTypeEndpoints
{
    public static void Map(RouteGroupBuilder admin)
    {
        var g = admin.MapGroup("/product-types");
        var manage = Permissions.SettingsManage;
        var read = Permissions.AnyOf(Permissions.SettingsManage, Permissions.ProductsView);

        g.MapGet("/", async (AppDbContext db) =>
            await db.ProductTypes.OrderBy(t => t.Name).Select(t => new TypeSummary(t.Id, t.Name, t.Attributes.Count, db.Products.Count(p => p.ProductTypeId == t.Id))).ToListAsync())
            .RequireAuthorization(read);

        g.MapGet("/{id:guid}", async (Guid id, AppDbContext db) =>
            await Load(db, id) is { } t ? Results.Ok(Detail(t)) : Results.NotFound())
            .Produces<TypeDetail>().RequireAuthorization(read);

        g.MapPost("/", async (TypeRequest req, AppDbContext db) =>
        {
            if (string.IsNullOrWhiteSpace(req.Name)) return Problems.Invalid("name", "Name is required");
            var name = req.Name.Trim();
            if (await db.ProductTypes.AnyAsync(t => t.Name == name)) return Problems.Duplicate("name", "This name is already in use");
            var t = new ProductType { Name = name };
            db.ProductTypes.Add(t);
            await db.SaveChangesAsync();
            return Results.Created($"/admin/product-types/{t.Id}", Detail(t));
        }).Produces<TypeDetail>(StatusCodes.Status201Created).RequireAuthorization(manage);

        g.MapPut("/{id:guid}", async (Guid id, TypeRequest req, AppDbContext db) =>
        {
            var t = await Load(db, id);
            if (t is null) return Results.NotFound();
            if (string.IsNullOrWhiteSpace(req.Name)) return Problems.Invalid("name", "Name is required");
            var name = req.Name.Trim();
            if (await db.ProductTypes.AnyAsync(x => x.Name == name && x.Id != id)) return Problems.Duplicate("name", "This name is already in use");
            t.Name = name;
            await db.SaveChangesAsync();
            return Results.Ok(Detail(t));
        }).Produces<TypeDetail>().RequireAuthorization(manage);

        g.MapDelete("/{id:guid}", async (Guid id, AppDbContext db) =>
        {
            var t = await db.ProductTypes.FindAsync(id);
            if (t is null) return Results.NotFound();
            if (await db.Products.AnyAsync(p => p.ProductTypeId == id)) return Problems.Conflict("in_use", "Products use this product type");
            db.ProductTypes.Remove(t);
            await db.SaveChangesAsync();
            return Results.NoContent();
        }).RequireAuthorization(manage);

        g.MapPost("/{id:guid}/attributes", async (Guid id, AttributeRequest req, AppDbContext db) =>
        {
            var t = await Load(db, id);
            if (t is null) return Results.NotFound();
            if (Check(req) is { } bad) return bad;
            if (t.Attributes.Any(a => a.Key == req.Key)) return Problems.Duplicate("key", "This key is already in use");
            var a = new AttributeDefinition { ProductTypeId = id, SortOrder = t.Attributes.Count == 0 ? 0 : t.Attributes.Max(x => x.SortOrder) + 1 };
            Apply(a, req);
            db.AttributeDefinitions.Add(a);
            await db.SaveChangesAsync();
            return Results.Created($"/admin/product-types/{id}/attributes/{a.Id}", Dto(a));
        }).RequireAuthorization(manage);

        g.MapPut("/{id:guid}/attributes/{attrId:guid}", async (Guid id, Guid attrId, AttributeRequest req, AppDbContext db) =>
        {
            var a = await db.AttributeDefinitions.FirstOrDefaultAsync(x => x.Id == attrId && x.ProductTypeId == id);
            if (a is null) return Results.NotFound();
            if (Check(req) is { } bad) return bad;
            if (await db.AttributeDefinitions.AnyAsync(x => x.ProductTypeId == id && x.Key == req.Key && x.Id != attrId))
                return Problems.Duplicate("key", "This key is already in use");
            // Key and kind are frozen once a product stores a value under the key (label, options, flags, order stay editable).
            // ponytail: loads the type's attribute blobs; add a jsonb "?" query if a type ever has many thousands of products.
            if ((a.Key != req.Key || a.Kind != req.Kind) &&
                (await db.Products.Where(p => p.ProductTypeId == id).Select(p => p.Attributes).ToListAsync()).Any(o => o.ContainsKey(a.Key)))
                return Problems.Conflict("in_use", "Products already have a value for this attribute, so its key and kind cannot change");
            Apply(a, req);
            await db.SaveChangesAsync();
            return Results.Ok(Dto(a));
        }).RequireAuthorization(manage);

        g.MapDelete("/{id:guid}/attributes/{attrId:guid}", async (Guid id, Guid attrId, AppDbContext db) =>
        {
            var a = await db.AttributeDefinitions.FirstOrDefaultAsync(x => x.Id == attrId && x.ProductTypeId == id);
            if (a is null) return Results.NotFound();
            db.AttributeDefinitions.Remove(a);
            await db.SaveChangesAsync();
            return Results.NoContent();
        }).RequireAuthorization(manage);

        g.MapPost("/{id:guid}/attributes/reorder", async (Guid id, IdsRequest req, AppDbContext db) =>
        {
            var attrs = await db.AttributeDefinitions.Where(a => a.ProductTypeId == id && req.Ids.Contains(a.Id)).ToDictionaryAsync(a => a.Id);
            if (attrs.Count != req.Ids.Distinct().Count()) return Problems.Invalid("ids", "Unknown attribute id");
            for (var i = 0; i < req.Ids.Length; i++) attrs[req.Ids[i]].SortOrder = i;
            await db.SaveChangesAsync();
            return Results.NoContent();
        }).RequireAuthorization(manage);
    }

    private static Task<ProductType?> Load(AppDbContext db, Guid id) =>
        db.ProductTypes.Include(t => t.Attributes).FirstOrDefaultAsync(t => t.Id == id);

    private static IResult? Check(AttributeRequest r) =>
        string.IsNullOrWhiteSpace(r.Label) ? Problems.Invalid("label", "Label is required") :
        r.Kind == AttributeKind.Select && (r.Options is null || !r.Options.Any(o => !string.IsNullOrWhiteSpace(o)))
            ? Problems.Invalid("options", "A Select attribute needs at least one option") : null;

    private static void Apply(AttributeDefinition a, AttributeRequest r)
    {
        a.Key = r.Key; a.Label = r.Label.Trim(); a.Kind = r.Kind;
        a.Options = r.Kind == AttributeKind.Select ? r.Options!.Select(o => o.Trim()).Where(o => o.Length > 0).Distinct().ToArray() : [];
        a.IsFilterable = r.IsFilterable; a.IsPublic = r.IsPublic ?? true;
    }

    private static AttributeDto Dto(AttributeDefinition a) => new(a.Id, a.Key, a.Label, a.Kind, a.Options, a.IsFilterable, a.IsPublic, a.SortOrder);
    private static TypeDetail Detail(ProductType t) => new(t.Id, t.Name, t.Attributes.OrderBy(a => a.SortOrder).Select(Dto).ToList());
}
