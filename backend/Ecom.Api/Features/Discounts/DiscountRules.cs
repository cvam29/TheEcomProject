using Ecom.Api.Data;

namespace Ecom.Api.Features.Discounts;

/// <summary>Error is one of not_found | inactive | not_started | expired | used_up | min_subtotal.</summary>
public record DiscountResult(bool Valid, decimal Amount, string? Error);

public static class DiscountRules
{
    /// <summary>
    /// Checks in order: not_found, inactive, not_started (StartsAt &gt; now), expired (EndsAt &lt;= now), used_up, min_subtotal (subtotal &lt; MinSubtotal).
    /// Amount: Percent = round(subtotal x Value / 100), Fixed = min(Value, subtotal). This is the read-only check; the
    /// UsedCount increment at order time is a conditional UPDATE in M7.
    /// </summary>
    public static DiscountResult Evaluate(Discount? d, decimal subtotal, DateTimeOffset now)
    {
        static DiscountResult Fail(string error) => new(false, 0m, error);
        if (d is null) return Fail("not_found");
        if (!d.IsActive) return Fail("inactive");
        if (d.StartsAt is { } s && s > now) return Fail("not_started");
        if (d.EndsAt is { } e && e <= now) return Fail("expired");
        if (d.MaxUses is { } m && d.UsedCount >= m) return Fail("used_up");
        if (d.MinSubtotal is { } min && subtotal < min) return Fail("min_subtotal");
        var amount = d.Type == DiscountType.Percent
            ? Math.Round(subtotal * d.Value / 100m, 2, MidpointRounding.AwayFromZero)
            : Math.Min(d.Value, subtotal);
        return new(true, amount, null);
    }
}
