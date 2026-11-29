using Ecom.Api.Auth;
using Ecom.Api.Common;
using Ecom.Api.Data;
using Microsoft.EntityFrameworkCore;

namespace Ecom.Api.Features.Discounts;

public record DiscountRequest(string? Code, DiscountType? Type, decimal? Value, decimal? MinSubtotal,
    DateTimeOffset? StartsAt, DateTimeOffset? EndsAt, int? MaxUses, bool? IsActive);

[System.Text.Json.Serialization.JsonConverter(typeof(System.Text.Json.Serialization.JsonStringEnumConverter))]
public enum DiscountStatus { Active, Scheduled, Expired, UsedUp, Inactive }

public record DiscountItem(Guid Id, string Code, DiscountType Type, decimal Value, decimal? MinSubtotal, DateTimeOffset? StartsAt,
    DateTimeOffset? EndsAt, int? MaxUses, int UsedCount, bool IsActive, DiscountStatus Status);

public static class DiscountEndpoints
{
    private const decimal MaxMoney = 9_999_999_999.99m; // numeric(12,2)

    // ponytail: unpaged list (a store has tens of discounts); add Paged<T> if that stops being true.
    public static void Map(RouteGroupBuilder admin)
    {
        var g = admin.MapGroup("/discounts");
        var view = Permissions.DiscountsView;
        var manage = Permissions.DiscountsManage;

        g.MapGet("/", async (AppDbContext db) =>
            (await db.Discounts.AsNoTracking().OrderBy(d => d.Code).ToListAsync()).Select(d => ToItem(d, DateTimeOffset.UtcNow)).ToList())
            .Produces<List<DiscountItem>>().RequireAuthorization(view);

        g.MapGet("/{id:guid}", async (Guid id, AppDbContext db) =>
            await db.Discounts.AsNoTracking().FirstOrDefaultAsync(d => d.Id == id) is { } d
                ? Results.Ok(ToItem(d, DateTimeOffset.UtcNow)) : Results.NotFound())
            .Produces<DiscountItem>().RequireAuthorization(view);

        g.MapPost("/", async (DiscountRequest req, AppDbContext db) =>
        {
            var d = new Discount();
            if (Apply(d, req) is { } bad) return bad;
            if (await db.Discounts.AnyAsync(x => x.Code == d.Code)) return Problems.Duplicate("code", "This code is already in use");
            db.Discounts.Add(d);
            await db.SaveChangesAsync();
            return Results.Created($"/admin/discounts/{d.Id}", ToItem(d, DateTimeOffset.UtcNow));
        }).Produces<DiscountItem>(StatusCodes.Status201Created).RequireAuthorization(manage);

        g.MapPut("/{id:guid}", async (Guid id, DiscountRequest req, AppDbContext db) =>
        {
            var d = await db.Discounts.FindAsync(id);
            if (d is null) return Results.NotFound();
            if (Apply(d, req) is { } bad) return bad;
            if (await db.Discounts.AnyAsync(x => x.Code == d.Code && x.Id != id)) return Problems.Duplicate("code", "This code is already in use");
            try { await db.SaveChangesAsync(); }
            catch (DbUpdateConcurrencyException) { return Problems.Conflict("concurrency", "This discount was changed by someone else. Reload and try again."); }
            return Results.Ok(ToItem(d, DateTimeOffset.UtcNow));
        }).Produces<DiscountItem>().RequireAuthorization(manage);

        // Redeemed discounts stay (orders reference the code); deactivate them instead.
        g.MapDelete("/{id:guid}", async (Guid id, AppDbContext db) =>
        {
            var d = await db.Discounts.FindAsync(id);
            if (d is null) return Results.NotFound();
            if (d.UsedCount > 0) return Problems.Conflict("in_use", "This discount has been used. Deactivate it instead.");
            db.Discounts.Remove(d);
            // xmin is in the DELETE's WHERE, so a redemption landing after the load above affects 0 rows
            try { await db.SaveChangesAsync(); }
            catch (DbUpdateConcurrencyException) { return Problems.Conflict("in_use", "This discount has been used. Deactivate it instead."); }
            return Results.NoContent();
        }).RequireAuthorization(manage);
    }

    /// <summary>Validates and copies the request onto <paramref name="d"/>; returns a 400 or null. IsActive defaults to true on create and is kept on update.</summary>
    private static IResult? Apply(Discount d, DiscountRequest r)
    {
        var code = r.Code?.Trim().ToUpperInvariant() ?? "";
        if (code.Length == 0) return Problems.Invalid("code", "Code is required");
        if (code.Length > 50) return Problems.Invalid("code", "Code is at most 50 characters");
        if (r.Type is not { } type) return Problems.Invalid("type", "Type is required (Percent or Fixed)");
        if (r.Value is not { } raw) return Problems.Invalid("value", "Value is required");
        if (Math.Abs(raw) > MaxMoney) return Problems.Invalid("value", "Value is too large");
        var value = Math.Round(raw, 2, MidpointRounding.AwayFromZero);
        if (value <= 0) return Problems.Invalid("value", "Value must be greater than 0");
        if (type == DiscountType.Percent && value > 100) return Problems.Invalid("value", "A percentage can be at most 100");
        decimal? min = null;
        if (r.MinSubtotal is { } m)
        {
            if (m < 0 || m > MaxMoney) return Problems.Invalid("minSubtotal", "Minimum order must be between 0 and " + MaxMoney);
            min = Math.Round(m, 2, MidpointRounding.AwayFromZero);
        }
        if (r.MaxUses is < 1) return Problems.Invalid("maxUses", "Max uses must be at least 1");
        if (r.StartsAt is { } s && r.EndsAt is { } e && e <= s) return Problems.Invalid("endsAt", "End must be after start");
        d.Code = code; d.Type = type; d.Value = value; d.MinSubtotal = min;
        // Npgsql writes timestamptz only from offset 0; the admin sends IST (+05:30). Same instant either way.
        d.StartsAt = r.StartsAt?.ToUniversalTime(); d.EndsAt = r.EndsAt?.ToUniversalTime(); d.MaxUses = r.MaxUses; d.IsActive = r.IsActive ?? d.IsActive;
        return null;
    }

    /// <summary>Same precedence as <see cref="DiscountRules.Evaluate"/>: Inactive, Scheduled, Expired, UsedUp, else Active.</summary>
    internal static DiscountStatus StatusOf(Discount d, DateTimeOffset now) =>
        !d.IsActive ? DiscountStatus.Inactive
        : d.StartsAt > now ? DiscountStatus.Scheduled
        : d.EndsAt <= now ? DiscountStatus.Expired
        : d.MaxUses is { } m && d.UsedCount >= m ? DiscountStatus.UsedUp
        : DiscountStatus.Active;

    private static DiscountItem ToItem(Discount d, DateTimeOffset now) =>
        new(d.Id, d.Code, d.Type, d.Value, d.MinSubtotal, d.StartsAt, d.EndsAt, d.MaxUses, d.UsedCount, d.IsActive, StatusOf(d, now));
}
