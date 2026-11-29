using System.Security.Claims;
using System.Text.RegularExpressions;
using Ecom.Api.Auth;
using Ecom.Api.Data;
using Microsoft.EntityFrameworkCore;

namespace Ecom.Api.Features.Customers;

/// <summary>An address as sent by the storefront: a saved address (with <c>label</c>) or an order's delivery address (label ignored).</summary>
public record AddressInput(string? Label, string? FullName, string? Phone, string? Line1, string? Line2, string? City, string? StateCode, string? Pincode);

public record AddressItem(Guid Id, string Label, string FullName, string Phone, string Line1, string? Line2, string City, string StateCode, string Pincode, bool IsDefault);

/// <summary>/store/me/addresses (spec "Customer addresses"): one default per user, the first saved becomes it; another user's address is a 404.</summary>
public static partial class AddressEndpoints
{
    public const int MaxPerUser = 50;

    public static void Map(WebApplication app)
    {
        var g = app.MapCustomer().MapGroup("/addresses");

        g.MapGet("/", async (ClaimsPrincipal user, AppDbContext db) =>
        {
            var uid = user.UserId();
            return (await db.CustomerAddresses.AsNoTracking().Where(a => a.UserId == uid)
                .OrderByDescending(a => a.IsDefault).ThenBy(a => a.Id).ToListAsync()).Select(ToItem).ToList();
        });

        g.MapPost("/", async (AddressInput req, ClaimsPrincipal user, AppDbContext db) =>
        {
            var uid = user.UserId()!.Value;
            var count = await db.CustomerAddresses.CountAsync(a => a.UserId == uid);
            var (ship, label, errors) = Check(req);
            if (count >= MaxPerUser) errors["addresses"] = [$"At most {MaxPerUser} saved addresses"];
            if (errors.Count > 0) return Results.ValidationProblem(errors);
            var a = new CustomerAddress { UserId = uid, Label = label, IsDefault = count == 0 };
            Copy(ship!, a);
            db.CustomerAddresses.Add(a);
            await db.SaveChangesAsync(); // two racing "first" addresses: the partial unique index makes the loser a 409 duplicate
            return Results.Created($"/store/me/addresses/{a.Id}", ToItem(a));
        });

        g.MapPut("/{id:guid}", async (Guid id, AddressInput req, ClaimsPrincipal user, AppDbContext db) =>
        {
            var uid = user.UserId();
            var a = await db.CustomerAddresses.FirstOrDefaultAsync(x => x.Id == id && x.UserId == uid);
            if (a is null) return Results.NotFound();
            var (ship, label, errors) = Check(req);
            if (errors.Count > 0) return Results.ValidationProblem(errors);
            a.Label = label;
            Copy(ship!, a);
            await db.SaveChangesAsync();
            return Results.Ok(ToItem(a));
        });

        g.MapDelete("/{id:guid}", async (Guid id, ClaimsPrincipal user, AppDbContext db) =>
        {
            var uid = user.UserId();
            var a = await db.CustomerAddresses.FirstOrDefaultAsync(x => x.Id == id && x.UserId == uid);
            if (a is null) return Results.NotFound();
            await using var tx = await db.Database.BeginTransactionAsync();
            db.CustomerAddresses.Remove(a);
            await db.SaveChangesAsync(); // the old default is gone before another is promoted, so the partial unique index never sees two
            if (a.IsDefault && await db.CustomerAddresses.Where(x => x.UserId == uid).OrderBy(x => x.Id).FirstOrDefaultAsync() is { } next)
            {
                next.IsDefault = true;
                await db.SaveChangesAsync();
            }
            await tx.CommitAsync();
            return Results.NoContent();
        });

        g.MapPost("/{id:guid}/default", async (Guid id, ClaimsPrincipal user, AppDbContext db) =>
        {
            var uid = user.UserId();
            if (!await db.CustomerAddresses.AnyAsync(x => x.Id == id && x.UserId == uid)) return Results.NotFound();
            await using var tx = await db.Database.BeginTransactionAsync();
            await db.CustomerAddresses.Where(x => x.UserId == uid && x.IsDefault && x.Id != id).ExecuteUpdateAsync(s => s.SetProperty(x => x.IsDefault, false));
            await db.CustomerAddresses.Where(x => x.Id == id && x.UserId == uid).ExecuteUpdateAsync(s => s.SetProperty(x => x.IsDefault, true));
            await tx.CommitAsync();
            return Results.NoContent();
        });
    }

    private static (ShippingAddress? Ship, string Label, Dictionary<string, string[]> Errors) Check(AddressInput req)
    {
        var errors = new Dictionary<string, string[]>();
        var ship = Validate(req, "", errors);
        var label = req.Label?.Trim() ?? "";
        if (label.Length > 50) errors["label"] = ["Label is at most 50 characters"];
        return (ship, label, errors);
    }

    /// <summary>
    /// Checks an address and returns it trimmed, or null with errors keyed <c>{prefix}field</c>: fullName, line1, city required; phone 7–20 of
    /// digits, + - ( ) and spaces; line2 optional; stateCode a GST state code (<see cref="IndianStates"/>); pincode 6 digits, not starting with 0.
    /// </summary>
    public static ShippingAddress? Validate(AddressInput a, string prefix, Dictionary<string, string[]> errors)
    {
        var before = errors.Count;
        string Req(string? v, string field, string label, int max)
        {
            var t = v?.Trim() ?? "";
            if (t.Length == 0) errors[prefix + field] = [$"{label} is required"];
            else if (t.Length > max) errors[prefix + field] = [$"{label} is at most {max} characters"];
            return t;
        }
        var fullName = Req(a.FullName, "fullName", "Full name", 200);
        var phone = a.Phone?.Trim() ?? "";
        if (!PhonePattern().IsMatch(phone)) errors[prefix + "phone"] = ["Enter a valid phone number"];
        var line1 = Req(a.Line1, "line1", "Address line 1", 200);
        var line2 = string.IsNullOrWhiteSpace(a.Line2) ? null : a.Line2.Trim();
        if (line2?.Length > 200) errors[prefix + "line2"] = ["Address line 2 is at most 200 characters"];
        var city = Req(a.City, "city", "City", 100);
        var state = a.StateCode?.Trim();
        if (!IndianStates.IsValid(state)) errors[prefix + "stateCode"] = ["Pick a valid state"];
        var pincode = a.Pincode?.Trim() ?? "";
        if (!PincodePattern().IsMatch(pincode)) errors[prefix + "pincode"] = ["Pincode must be 6 digits, not starting with 0"];
        return errors.Count > before ? null : new ShippingAddress(fullName, phone, line1, line2, city, state!, pincode);
    }

    public static ShippingAddress ToShipping(CustomerAddress a) => new(a.FullName, a.Phone, a.Line1, a.Line2, a.City, a.StateCode, a.Pincode);

    private static void Copy(ShippingAddress s, CustomerAddress a)
    {
        a.FullName = s.FullName; a.Phone = s.Phone; a.Line1 = s.Line1; a.Line2 = s.Line2; a.City = s.City; a.StateCode = s.StateCode; a.Pincode = s.Pincode;
    }

    private static AddressItem ToItem(CustomerAddress a) =>
        new(a.Id, a.Label, a.FullName, a.Phone, a.Line1, a.Line2, a.City, a.StateCode, a.Pincode, a.IsDefault);

    [GeneratedRegex(@"^[0-9+()\- ]{7,20}$")]
    private static partial Regex PhonePattern();

    [GeneratedRegex(@"^[1-9][0-9]{5}$")]
    private static partial Regex PincodePattern();
}
