using Ecom.Api.Auth;
using Ecom.Api.Common;
using Ecom.Api.Data;
using Ecom.Api.Features.Catalog;
using Microsoft.EntityFrameworkCore;

namespace Ecom.Api.Features.Orders;

public record AdminOrderItem(Guid Id, string Number, DateTimeOffset CreatedAt, string Email, string CustomerName, OrderStatus Status,
    PaymentStatus PaymentStatus, string PaymentMethod, decimal Total, decimal BalanceDue, int ItemCount, bool IsGuest);

/// <summary>/admin/orders. M7: the list. Detail, status, payments and returns come in M8.</summary>
public static class OrderEndpoints
{
    private static readonly TimeSpan Ist = new(5, 30, 0);

    public static void Map(RouteGroupBuilder admin)
    {
        var g = admin.MapGroup("/orders");

        // q: "#1042" matches the number only; otherwise the exact number or any part of the email (case-insensitive).
        // from/to: calendar days in IST, both inclusive. Newest first.
        g.MapGet("/", async (string? q, OrderStatus? status, PaymentStatus? paymentStatus, DateOnly? from, DateOnly? to, int? page, int? pageSize, AppDbContext db) =>
        {
            var query = db.Orders.AsNoTracking();
            if (!string.IsNullOrWhiteSpace(q))
            {
                var t = q.Trim();
                if (t.StartsWith('#')) { var n = t[1..]; query = query.Where(o => o.Number == n); }
                else { var like = $"%{StoreCatalogEndpoints.EscapeLike(t)}%"; query = query.Where(o => o.Number == t || EF.Functions.ILike(o.Email, like)); }
            }
            if (status is { } s) query = query.Where(o => o.Status == s);
            if (paymentStatus is { } ps) query = query.Where(o => o.PaymentStatus == ps);
            // Npgsql only writes UTC offsets to timestamptz
            if (from is { } f) { var start = new DateTimeOffset(f.ToDateTime(TimeOnly.MinValue), Ist).ToUniversalTime(); query = query.Where(o => o.CreatedAt >= start); }
            if (to is { } d) { var end = new DateTimeOffset(d.AddDays(1).ToDateTime(TimeOnly.MinValue), Ist).ToUniversalTime(); query = query.Where(o => o.CreatedAt < end); }

            var (pg, size) = Paging.Clamp(page, pageSize);
            var total = await query.CountAsync();
            var rows = await query.OrderByDescending(o => o.CreatedAt).ThenByDescending(o => o.Id).Skip((pg - 1) * size).Take(size)
                .Select(o => new { o.Id, o.Number, o.CreatedAt, o.Email, o.ShippingAddress, o.Status, o.PaymentStatus, o.PaymentMethod, o.Total,
                    o.ReturnedTotal, o.AmountPaid, IsGuest = o.UserId == null, Items = o.Lines.Sum(l => l.Quantity) })
                .ToListAsync();
            return new Paged<AdminOrderItem>(rows.Select(o => new AdminOrderItem(o.Id, o.Number, o.CreatedAt, o.Email, o.ShippingAddress.FullName,
                o.Status, o.PaymentStatus, o.PaymentMethod, o.Total, Order.Due(o.Status, o.Total, o.ReturnedTotal, o.AmountPaid), o.Items, o.IsGuest)).ToList(), total, pg, size);
        }).RequireAuthorization(Permissions.OrdersView);
    }
}
