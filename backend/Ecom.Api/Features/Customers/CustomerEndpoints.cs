using Ecom.Api.Auth;
using Ecom.Api.Common;
using Ecom.Api.Data;
using Ecom.Api.Features.Catalog;
using Ecom.Api.Features.Orders;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using static Ecom.Api.Features.Staff.RoleEndpoints;

namespace Ecom.Api.Features.Customers;

/// <summary>TotalSpent = Σ (AmountPaid − AmountRefunded) over the customer's own orders (guest orders with the same email are not theirs).</summary>
public record CustomerItem(Guid Id, string Email, string FullName, string? Phone, int OrderCount, decimal TotalSpent, bool IsBlocked, DateTimeOffset CreatedAt);
public record CustomerDetail(Guid Id, string Email, string FullName, string? Phone, int OrderCount, decimal TotalSpent, bool IsBlocked,
    DateTimeOffset CreatedAt, bool EmailConfirmed, List<OrderSummary> Orders, List<AddressItem> Addresses);
public record BlockRequest(bool? IsBlocked);

/// <summary>
/// /admin/customers (spec §7.2 "Guest checkout": registered customers only). Every route is scoped to non-staff users, so a staff or Owner id
/// is a 404 and customers.manage can never touch staff accounts.
/// </summary>
public static class CustomerEndpoints
{
    public static void Map(RouteGroupBuilder admin)
    {
        var g = admin.MapGroup("/customers");

        // q: any part of the email or the name, case-insensitive. Newest first.
        g.MapGet("/", async (string? q, int? page, int? pageSize, AppDbContext db) =>
        {
            var query = db.Users.AsNoTracking().Where(u => !u.IsStaff);
            if (!string.IsNullOrWhiteSpace(q))
            {
                var like = $"%{StoreCatalogEndpoints.EscapeLike(q.Trim())}%";
                query = query.Where(u => EF.Functions.ILike(u.Email!, like) || EF.Functions.ILike(u.FullName, like));
            }
            var (p, size) = Paging.Clamp(page, pageSize);
            var total = await query.CountAsync();
            var items = await Project(query.OrderByDescending(u => u.CreatedAt).ThenByDescending(u => u.Id).Skip((p - 1) * size).Take(size), db).ToListAsync();
            return new Paged<CustomerItem>(items, total, p, size);
        }).RequireAuthorization(Permissions.CustomersView);

        g.MapGet("/{id:guid}", async (Guid id, AppDbContext db) =>
        {
            var c = await Project(db.Users.AsNoTracking().Where(u => u.Id == id && !u.IsStaff), db).SingleOrDefaultAsync();
            if (c is null) return Results.NotFound();
            var confirmed = await db.Users.Where(u => u.Id == id).Select(u => u.EmailConfirmed).SingleAsync();
            var orders = (await db.Orders.AsNoTracking().Where(o => o.UserId == id).OrderByDescending(o => o.CreatedAt).ThenByDescending(o => o.Id)
                    .Select(o => new { o.Number, o.CreatedAt, o.Status, o.PaymentStatus, o.Total, o.ReturnedTotal, o.AmountPaid, Items = o.Lines.Sum(l => l.Quantity) })
                    .ToListAsync())
                .Select(o => new OrderSummary(o.Number, o.CreatedAt, o.Status, o.PaymentStatus, o.Total, Order.Due(o.Status, o.Total, o.ReturnedTotal, o.AmountPaid), o.Items))
                .ToList();
            var addresses = await db.CustomerAddresses.AsNoTracking().Where(a => a.UserId == id).OrderByDescending(a => a.IsDefault).ThenBy(a => a.Id)
                .Select(a => new AddressItem(a.Id, a.Label, a.FullName, a.Phone, a.Line1, a.Line2, a.City, a.StateCode, a.Pincode, a.IsDefault))
                .ToListAsync();
            return Results.Ok(new CustomerDetail(c.Id, c.Email, c.FullName, c.Phone, c.OrderCount, c.TotalSpent, c.IsBlocked, c.CreatedAt, confirmed, orders, addresses));
        }).Produces<CustomerDetail>().RequireAuthorization(Permissions.CustomersView);

        // Blocking rotates the security stamp, so refresh tokens stop working at once (an issued access token lives until it expires).
        g.MapPut("/{id:guid}/blocked", async (Guid id, BlockRequest req, UserManager<AppUser> users, AppDbContext db) =>
        {
            if (req.IsBlocked is not { } blocked) return Problems.Invalid("isBlocked", "Send true or false");
            var user = await users.FindByIdAsync(id.ToString());
            if (user is null || user.IsStaff) return Results.NotFound();
            if (user.IsBlocked != blocked)
            {
                await using var tx = await db.Database.BeginTransactionAsync();
                user.IsBlocked = blocked;
                await Check(users.UpdateAsync(user));
                await Check(users.UpdateSecurityStampAsync(user));
                await tx.CommitAsync();
            }
            return Results.Ok(await Project(db.Users.AsNoTracking().Where(u => u.Id == id), db).SingleAsync());
        }).Produces<CustomerItem>().RequireAuthorization(Permissions.CustomersManage);
    }

    private static IQueryable<CustomerItem> Project(IQueryable<AppUser> q, AppDbContext db) =>
        q.Select(u => new CustomerItem(u.Id, u.Email!, u.FullName, u.Phone,
            db.Orders.Count(o => o.UserId == u.Id),
            db.Orders.Where(o => o.UserId == u.Id).Sum(o => (decimal?)(o.AmountPaid - o.AmountRefunded)) ?? 0m,
            u.IsBlocked, u.CreatedAt));
}
