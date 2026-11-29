using Ecom.Api.Data;
using Ecom.Api.Features.Catalog;

namespace Ecom.Api.Tests;

public class StockRulesTests
{
    [Theory]
    [InlineData(true, 10, 5, "InStock")]
    [InlineData(true, 6, 5, "InStock")]
    [InlineData(true, 5, 5, "Low")]
    [InlineData(true, 1, 5, "Low")]
    [InlineData(true, 0, 5, "OutOfStock")]
    [InlineData(true, -2, 5, "OutOfStock")]
    [InlineData(false, 0, 5, "InStock")]
    public void StockRules_Theory(bool tracked, int stock, int threshold, string expected)
    {
        var v = new ProductVariant { TrackInventory = tracked, Stock = stock, LowStockThreshold = threshold };
        Assert.Equal(expected, StockRules.Availability(v));
    }

    [Fact]
    public void Apply_BelowZero_Throws_AndKeepsStock()
    {
        var v = new ProductVariant { Stock = 2 };
        var ex = Assert.Throws<OutOfStockException>(() => StockRules.Apply(v, -3));
        Assert.Equal(v.Id, ex.VariantId);
        Assert.Equal(2, v.Stock);
        StockRules.Apply(v, -2);
        Assert.Equal(0, v.Stock);
    }

    [Fact]
    public void Apply_Untracked_NeverThrows_NeverChanges()
    {
        var v = new ProductVariant { TrackInventory = false, Stock = 1 };
        StockRules.Apply(v, -50);
        Assert.Equal(1, v.Stock);
    }
}
