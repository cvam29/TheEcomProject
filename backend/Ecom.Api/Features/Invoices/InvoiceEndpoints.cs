using System.Security.Claims;
using Ecom.Api.Auth;
using Ecom.Api.Common;
using Ecom.Api.Data;
using Ecom.Api.Features.Orders;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;

namespace Ecom.Api.Features.Invoices;

/// <summary>The store order detail's <c>invoice</c>: the issued tax invoice or receipt, never a credit note.</summary>
public record InvoiceRef(string Number, DateOnly Date, InvoiceKind Kind);

/// <summary>
/// Spec §7.7: the admin preview (InvoiceDocument JSON) and the PDF for admin, guest (token) and customer (owner). The PDF is 404 until
/// the order has shipped; a wrong token or someone else's order is the same 404.
/// </summary>
public static class InvoiceEndpoints
{
    public static void Map(WebApplication app, RouteGroupBuilder admin)
    {
        admin.MapGet("/orders/{number}/invoice", async (string number, AppDbContext db, IOptions<StoreOptions> store) =>
            await Load(db, o => o.Number == number) is { } o
                ? Results.Ok(InvoiceDocument.ForOrder(o, await Issued(db, o.Id), store.Value))
                : Results.NotFound())
            .Produces<InvoiceDocument>().RequireAuthorization(Permissions.OrdersView);

        admin.MapGet("/orders/{number}/invoice.pdf", (string number, AppDbContext db, IOptions<StoreOptions> store, HttpContext http) =>
            PdfAsync(db, o => o.Number == number, store.Value, http))
            .RequireAuthorization(Permissions.OrdersView);

        app.MapGet("/store/orders/{number}/invoice.pdf", async (string number, string? token, AppDbContext db, IOptions<StoreOptions> store, HttpContext http) =>
        {
            // Compare the token in constant time before rendering anything.
            var t = await db.Orders.AsNoTracking().Where(o => o.Number == number).Select(o => o.AccessToken).FirstOrDefaultAsync();
            return t is not null && StoreOrderEndpoints.TokenMatches(t, token) ? await PdfAsync(db, o => o.Number == number, store.Value, http) : Results.NotFound();
        });

        app.MapCustomer().MapGet("/orders/{number}/invoice.pdf", (string number, ClaimsPrincipal user, AppDbContext db, IOptions<StoreOptions> store, HttpContext http) =>
        {
            var uid = user.UserId();
            return PdfAsync(db, o => o.Number == number && o.UserId == uid, store.Value, http);
        });
    }

    public static Task<InvoiceRef?> RefAsync(AppDbContext db, Guid orderId) =>
        db.Invoices.AsNoTracking().Where(i => i.OrderId == orderId && i.Kind != InvoiceKind.CreditNote)
            .Select(i => new InvoiceRef(i.Number, i.InvoiceDate, i.Kind)).FirstOrDefaultAsync();

    private static Task<Invoice?> Issued(AppDbContext db, Guid orderId) =>
        db.Invoices.AsNoTracking().FirstOrDefaultAsync(i => i.OrderId == orderId && i.Kind != InvoiceKind.CreditNote);

    private static Task<Order?> Load(AppDbContext db, System.Linq.Expressions.Expression<Func<Order, bool>> match) =>
        db.Orders.AsNoTracking().Include(o => o.Lines).FirstOrDefaultAsync(match);

    private static async Task<IResult> PdfAsync(AppDbContext db, System.Linq.Expressions.Expression<Func<Order, bool>> match, StoreOptions store, HttpContext http)
    {
        if (await Load(db, match) is not { } o || await Issued(db, o.Id) is not { } issued) return Results.NotFound();
        // Numbers are letters, digits and '-' only (TaxOptions.PrefixesValid), so the quoted filename needs no escaping.
        http.Response.Headers.ContentDisposition = $"attachment; filename=\"{issued.Number}.pdf\"";
        return Results.Bytes(InvoicePdf.Render(InvoiceDocument.ForOrder(o, issued, store)), "application/pdf");
    }
}
