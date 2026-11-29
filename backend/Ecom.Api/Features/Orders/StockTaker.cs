using Ecom.Api.Data;
using Microsoft.EntityFrameworkCore;

namespace Ecom.Api.Features.Orders;

public static class StockTaker
{
    /// <summary>
    /// <c>UPDATE … SET stock = stock − qty WHERE id = @id AND (NOT track_inventory OR stock &gt;= qty)</c>; false when no row matched
    /// (sold out meanwhile, or the variant is gone). Untracked stock is left as is (StockRules: untracked never changes).
    /// Runs in the caller's transaction; under READ COMMITTED a concurrent sale makes this re-check the fresh row, so the last unit is never oversold.
    /// </summary>
    public static async Task<bool> TryTakeAsync(AppDbContext db, Guid variantId, int qty) =>
        await db.ProductVariants.Where(v => v.Id == variantId && (!v.TrackInventory || v.Stock >= qty))
            .ExecuteUpdateAsync(s => s.SetProperty(v => v.Stock, v => v.TrackInventory ? v.Stock - qty : v.Stock)) == 1;

    /// <summary><c>UPDATE … SET used_count = used_count + 1 WHERE id = @id AND (max_uses IS NULL OR used_count &lt; max_uses)</c>.</summary>
    public static async Task<bool> TryUseDiscountAsync(AppDbContext db, Guid discountId) =>
        await db.Discounts.Where(d => d.Id == discountId && (d.MaxUses == null || d.UsedCount < d.MaxUses))
            .ExecuteUpdateAsync(s => s.SetProperty(d => d.UsedCount, d => d.UsedCount + 1)) == 1;
}
