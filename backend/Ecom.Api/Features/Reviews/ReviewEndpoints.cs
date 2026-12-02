using System.Security.Claims;
using System.Text;
using Ecom.Api.Auth;
using Ecom.Api.Common;
using Ecom.Api.Data;
using Ecom.Api.Features.Orders;
using Microsoft.EntityFrameworkCore;

namespace Ecom.Api.Features.Reviews;

public record ReviewRequest(Guid? VariantId, int? Rating, string? Body);
public record ReviewItem(Guid Id, string Name, int Rating, string? Body, DateTimeOffset CreatedAt);
public record ProductReviews(decimal Average, int Count, Paged<ReviewItem> Reviews);
public record AdminReviewItem(Guid Id, string ProductName, string ProductSlug, string Name, int Rating, string? Body, bool Hidden, DateTimeOffset CreatedAt);

/// <summary>
/// Product reviews (docs/superpowers/specs/2026-12-02-product-reviews-design.md): a buyer reviews a product from a Delivered order,
/// by the order's token (guest) or as the signed-in customer who placed it; the product page lists the visible ones; staff hide them.
/// </summary>
public static class ReviewEndpoints
{
    private const int MaxBody = 2000;

    public static void Map(WebApplication app, RouteGroupBuilder admin)
    {
        // A wrong number and a wrong token give the same 404, as the order view does.
        app.MapPost("/store/orders/{number}/reviews", async (string number, string? token, ReviewRequest req, AppDbContext db) =>
        {
            var o = await db.Orders.AsNoTracking().Include(x => x.Lines).FirstOrDefaultAsync(x => x.Number == number);
            return o is not null && StoreOrderEndpoints.TokenMatches(o.AccessToken, token) ? await PostAsync(db, o, req) : Results.NotFound();
        }).Produces<ReviewItem>(StatusCodes.Status201Created);

        app.MapCustomer().MapPost("/orders/{number}/reviews", async (string number, ReviewRequest req, ClaimsPrincipal user, AppDbContext db) =>
        {
            var uid = user.UserId();
            var o = await db.Orders.AsNoTracking().Include(x => x.Lines).FirstOrDefaultAsync(x => x.Number == number && x.UserId == uid);
            return o is null ? Results.NotFound() : await PostAsync(db, o, req);
        }).Produces<ReviewItem>(StatusCodes.Status201Created);

        app.MapGet("/store/products/{slug}/reviews", async (string slug, int? page, int? pageSize, AppDbContext db) =>
        {
            var productId = await db.Products.Where(p => p.Slug == slug && p.Status == ProductStatus.Active).Select(p => (Guid?)p.Id).FirstOrDefaultAsync();
            if (productId is null) return Results.NotFound();
            var (pg, size) = Paging.Clamp(page, pageSize);
            var visible = db.Reviews.AsNoTracking().Where(r => r.ProductId == productId && !r.Hidden);
            var count = await visible.CountAsync();
            var average = count == 0 ? 0m : Math.Round((decimal)await visible.AverageAsync(r => r.Rating), 1);
            var items = await visible.OrderByDescending(r => r.CreatedAt).ThenByDescending(r => r.Id).Skip((pg - 1) * size).Take(size)
                .Select(r => new ReviewItem(r.Id, r.DisplayName, r.Rating, r.Body, r.CreatedAt)).ToListAsync();
            return Results.Ok(new ProductReviews(average, count, new Paged<ReviewItem>(items, count, pg, size)));
        }).Produces<ProductReviews>();

        var g = admin.MapGroup("/reviews");
        g.MapGet("/", async (int? page, int? pageSize, AppDbContext db) =>
        {
            var (pg, size) = Paging.Clamp(page, pageSize);
            var total = await db.Reviews.CountAsync();
            var items = await db.Reviews.AsNoTracking().OrderByDescending(r => r.CreatedAt).ThenByDescending(r => r.Id).Skip((pg - 1) * size).Take(size)
                .Join(db.Products, r => r.ProductId, p => p.Id,
                    (r, p) => new AdminReviewItem(r.Id, p.Name, p.Slug, r.DisplayName, r.Rating, r.Body, r.Hidden, r.CreatedAt))
                .ToListAsync();
            return new Paged<AdminReviewItem>(items, total, pg, size);
        }).RequireAuthorization(Permissions.ProductsView);

        g.MapPost("/{id:guid}/hide", (Guid id, AppDbContext db) => SetHiddenAsync(db, id, true)).RequireAuthorization(Permissions.ProductsManage);
        g.MapPost("/{id:guid}/unhide", (Guid id, AppDbContext db) => SetHiddenAsync(db, id, false)).RequireAuthorization(Permissions.ProductsManage);
    }

    private static async Task<IResult> SetHiddenAsync(AppDbContext db, Guid id, bool hidden) =>
        await db.Reviews.Where(r => r.Id == id).ExecuteUpdateAsync(s => s.SetProperty(r => r.Hidden, hidden)) == 0
            ? Results.NotFound()
            : Results.NoContent();

    private static async Task<IResult> PostAsync(AppDbContext db, Order o, ReviewRequest req)
    {
        if (req.Rating is not (>= 1 and <= 5)) return Problems.Invalid("rating", "Choose 1 to 5 stars");
        var body = string.IsNullOrWhiteSpace(req.Body) ? null : req.Body.Trim();
        if (body?.Length > MaxBody) return Problems.Invalid("body", $"Keep the review to {MaxBody} characters");
        if (req.VariantId is not { } variantId || o.Lines.All(l => l.VariantId != variantId))
            return Problems.Invalid("variantId", "This item isn't on the order");
        if (o.Status != OrderStatus.Delivered) return Problems.Conflict("not_delivered", "You can review an item once the order is delivered.");

        // Ordered variants can't be deleted (OrderLine FK is Restrict), so the product is always there.
        var productId = await db.ProductVariants.Where(v => v.Id == variantId).Select(v => v.ProductId).SingleAsync();
        var email = o.Email.ToLowerInvariant();
        if (await db.Reviews.AnyAsync(r => r.ProductId == productId && r.Email == email))
            return Problems.Conflict("already_reviewed", "You've already reviewed this product.");
        var review = new Review
        {
            ProductId = productId, OrderId = o.Id, Email = email, DisplayName = ShortName(o.ShippingAddress.FullName), Rating = req.Rating.Value, Body = body,
        };
        db.Reviews.Add(review);
        await db.SaveChangesAsync(); // a racing second post hits the unique index: DuplicateKey turns it into 409
        return Results.Created((string?)null, new ReviewItem(review.Id, review.DisplayName, review.Rating, review.Body, review.CreatedAt));
    }

    /// <summary>The order's variants whose product this order's buyer has reviewed; empty until the order is Delivered.</summary>
    public static async Task<List<Guid>> ReviewedAsync(AppDbContext db, Order o)
    {
        if (o.Status != OrderStatus.Delivered) return [];
        var variantIds = o.Lines.Select(l => l.VariantId).ToList();
        var email = o.Email.ToLowerInvariant();
        return await db.ProductVariants.Where(v => variantIds.Contains(v.Id) && db.Reviews.Any(r => r.ProductId == v.ProductId && r.Email == email))
            .Select(v => v.Id).ToListAsync();
    }

    /// <summary>"Asha Rao" → "Asha R.": enough to feel real, not enough to identify the buyer.</summary>
    public static string ShortName(string fullName)
    {
        var parts = fullName.Split(' ', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries);
        if (parts.Length == 0) return "A buyer";
        return parts.Length == 1 ? parts[0] : $"{parts[0]} {Rune.ToUpperInvariant(parts[^1].EnumerateRunes().First())}.";
    }
}
