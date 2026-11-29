using Ecom.Api.Auth;
using Ecom.Api.Data;
using Ecom.Api.Features.Invoices;
using Ecom.Api.Features.Orders;
using Microsoft.EntityFrameworkCore;

namespace Ecom.Api.Features.Dashboard;

public record LowStockItem(Guid VariantId, Guid ProductId, string ProductName, string VariantName, string Sku, int Stock, int LowStockThreshold);

/// <summary>
/// Revenue = Σ (AmountPaid − AmountRefunded) of non-cancelled orders placed in the window (by CreatedAt). Windows are IST calendar days,
/// today included: "7d" starts at 00:00 IST six days ago.
/// </summary>
public record DashboardDto(int OrdersToday, int Orders7d, decimal Revenue7d, decimal Revenue30d, int PendingOrders,
    List<LowStockItem> LowStock, List<AdminOrderItem> LatestOrders);

public static class DashboardEndpoints
{
    public const int LowStockLimit = 10;

    public static void Map(RouteGroupBuilder admin) =>
        admin.MapGet("/dashboard", async (AppDbContext db) =>
        {
            var now = DateTimeOffset.UtcNow;
            var (today, week, month) = (Since(now, 1), Since(now, 7), Since(now, 30));
            var orders = db.Orders.AsNoTracking();
            async Task<decimal> Revenue(DateTimeOffset from) =>
                await orders.Where(o => o.CreatedAt >= from && o.Status != OrderStatus.Cancelled).SumAsync(o => (decimal?)(o.AmountPaid - o.AmountRefunded)) ?? 0m;

            // Tracked variants at or below their threshold (archived products left out), emptiest first.
            var lowStock = await db.ProductVariants.AsNoTracking().Where(v => v.TrackInventory && v.Stock <= v.LowStockThreshold)
                .Join(db.Products.Where(p => p.Status != ProductStatus.Archived), v => v.ProductId, p => p.Id,
                    (v, p) => new { v, p.Name })
                .OrderBy(x => x.v.Stock).ThenByDescending(x => x.v.LowStockThreshold).ThenBy(x => x.v.Sku).Take(LowStockLimit)
                .Select(x => new LowStockItem(x.v.Id, x.v.ProductId, x.Name, x.v.Name, x.v.Sku, x.v.Stock, x.v.LowStockThreshold)).ToListAsync();

            var latest = (await orders.OrderByDescending(o => o.CreatedAt).ThenByDescending(o => o.Id).Take(5)
                    .Select(o => new { o.Id, o.Number, o.CreatedAt, o.Email, o.ShippingAddress, o.Status, o.PaymentStatus, o.PaymentMethod, o.Total,
                        o.ReturnedTotal, o.AmountPaid, IsGuest = o.UserId == null, Items = o.Lines.Sum(l => l.Quantity) })
                    .ToListAsync())
                .Select(o => new AdminOrderItem(o.Id, o.Number, o.CreatedAt, o.Email, o.ShippingAddress.FullName, o.Status, o.PaymentStatus, o.PaymentMethod,
                    o.Total, Order.Due(o.Status, o.Total, o.ReturnedTotal, o.AmountPaid), o.Items, o.IsGuest))
                .ToList();

            return new DashboardDto(
                await orders.CountAsync(o => o.CreatedAt >= today), await orders.CountAsync(o => o.CreatedAt >= week),
                await Revenue(week), await Revenue(month), await orders.CountAsync(o => o.Status == OrderStatus.Pending), lowStock, latest);
        }).RequireAuthorization(Permissions.OrdersView);

    /// <summary>00:00 IST on the first of the last <paramref name="days"/> IST calendar days (today included), as UTC (Npgsql writes only UTC).</summary>
    public static DateTimeOffset Since(DateTimeOffset now, int days) =>
        new DateTimeOffset(IndiaTime.Today(now).AddDays(1 - days).ToDateTime(TimeOnly.MinValue), new TimeSpan(5, 30, 0)).ToUniversalTime();
}
