using Ecom.Api.Data;
using Ecom.Api.Features.Discounts;

namespace Ecom.Api.Tests;

public class DiscountRulesTests
{
    private static readonly DateTimeOffset Now = new(2026, 6, 1, 12, 0, 0, TimeSpan.Zero);

    private static Discount D(Action<Discount>? tweak = null)
    {
        var d = new Discount { Code = "X", Type = DiscountType.Percent, Value = 10 };
        tweak?.Invoke(d);
        return d;
    }

    public static TheoryData<Discount?, decimal, string> Errors => new()
    {
        { null, 100, "not_found" },
        { D(d => d.IsActive = false), 100, "inactive" },
        { D(d => d.StartsAt = Now.AddMinutes(1)), 100, "not_started" },
        { D(d => d.EndsAt = Now), 100, "expired" },
        { D(d => { d.MaxUses = 5; d.UsedCount = 5; }), 100, "used_up" },
        { D(d => d.MinSubtotal = 500), 499.99m, "min_subtotal" },
        // checked in order: inactive beats everything, not_started beats used_up and min_subtotal
        { D(d => { d.IsActive = false; d.EndsAt = Now.AddDays(-1); }), 100, "inactive" },
        { D(d => { d.StartsAt = Now.AddDays(1); d.MaxUses = 1; d.UsedCount = 1; d.MinSubtotal = 999; }), 100, "not_started" },
    };

    [Theory, MemberData(nameof(Errors))]
    public void Invalid_ReturnsFirstFailingError(Discount? d, decimal subtotal, string error)
    {
        var r = DiscountRules.Evaluate(d, subtotal, Now);
        Assert.False(r.Valid);
        Assert.Equal(0m, r.Amount);
        Assert.Equal(error, r.Error);
    }

    [Theory]
    [InlineData(DiscountType.Percent, 10, 999.99, 100.00)]  // 99.999 -> 100.00
    [InlineData(DiscountType.Percent, 12.5, 0.10, 0.01)]    // 0.0125 -> 0.01
    [InlineData(DiscountType.Percent, 50, 0.01, 0.01)]      // 0.005 rounds away from zero
    [InlineData(DiscountType.Percent, 100, 250, 250)]
    [InlineData(DiscountType.Fixed, 500, 300, 300)]         // capped at the subtotal
    [InlineData(DiscountType.Fixed, 50, 300, 50)]
    public void Valid_ComputesAmount(DiscountType type, double value, double subtotal, double expected)
    {
        var r = DiscountRules.Evaluate(D(d => { d.Type = type; d.Value = (decimal)value; }), (decimal)subtotal, Now);
        Assert.True(r.Valid);
        Assert.Null(r.Error);
        Assert.Equal((decimal)expected, r.Amount);
    }

    [Fact]
    public void Boundaries_StartAndMinInclusive_EndExclusive()
    {
        Assert.True(DiscountRules.Evaluate(D(d => d.StartsAt = Now), 100, Now).Valid);
        Assert.True(DiscountRules.Evaluate(D(d => d.MinSubtotal = 100), 100, Now).Valid);
        Assert.Equal("expired", DiscountRules.Evaluate(D(d => d.EndsAt = Now), 100, Now).Error);
        Assert.True(DiscountRules.Evaluate(D(d => { d.MaxUses = 5; d.UsedCount = 4; }), 100, Now).Valid);
    }
}
