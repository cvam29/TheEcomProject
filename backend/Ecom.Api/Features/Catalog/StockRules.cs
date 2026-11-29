using Ecom.Api.Data;

namespace Ecom.Api.Features.Catalog;

public class OutOfStockException(Guid variantId) : Exception($"Variant {variantId} is out of stock")
{
    public Guid VariantId { get; } = variantId;
}

public static class StockRules
{
    /// <summary>Adds <paramref name="delta"/> (negative = sale). Untracked variants never change or throw.</summary>
    public static void Apply(ProductVariant v, int delta)
    {
        if (!v.TrackInventory) return;
        if (v.Stock + delta < 0) throw new OutOfStockException(v.Id);
        v.Stock += delta;
    }

    public static string Availability(ProductVariant v) =>
        !v.TrackInventory ? "InStock" : v.Stock <= 0 ? "OutOfStock" : v.Stock <= v.LowStockThreshold ? "Low" : "InStock";
}
