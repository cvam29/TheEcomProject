using System.Globalization;
using System.Security.Claims;
using Ecom.Api.Auth;
using Ecom.Api.Common;
using Ecom.Api.Data;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;
using QRCoder;

namespace Ecom.Api.Features.Orders;

/// <summary>Spec §7.7 "UPI payment method": a upi://pay link (and its QR code) for the current balance due. No automatic verification.</summary>
public static class UpiLink
{
    /// <summary>The link exactly as the mock-up builds it: spaces as %20, the amount as 0.00 in the invariant culture.</summary>
    public static string For(Order o, StoreOptions s) =>
        $"upi://pay?pa={s.UpiId}&pn={Uri.EscapeDataString(s.UpiPayee ?? "")}&am={OrderMoney.BalanceDue(o).ToString("0.00", CultureInfo.InvariantCulture)}"
        + $"&cu=INR&tn={Uri.EscapeDataString("Order " + o.Number)}";

    /// <summary>
    /// The link only when the shopper chose UPI and something is due (never on a Cancelled order, whose balance is 0).
    /// Also null when the store has no UPI id, since a link without a payee can't be paid.
    /// </summary>
    public static string? Of(Order o, StoreOptions s) =>
        o.PaymentMethod == "UPI" && OrderMoney.BalanceDue(o) > 0 && !string.IsNullOrWhiteSpace(s.UpiId) ? For(o, s) : null;

    /// <summary>The QR code as SVG, or 404 when there's no link.</summary>
    public static IResult Qr(string? link) =>
        link is null ? Results.NotFound()
            : Results.Text(new SvgQRCode(QRCodeGenerator.GenerateQrCode(link, QRCodeGenerator.ECCLevel.M)).GetGraphic(6), "image/svg+xml");

    /// <summary>Storefront QR routes: the guest one needs the order's token (a wrong token is the same 404), the customer one ownership.</summary>
    public static void Map(WebApplication app)
    {
        app.MapGet("/store/orders/{number}/upi-qr.svg", async (string number, string? token, AppDbContext db, IOptions<StoreOptions> store) =>
        {
            var o = await db.Orders.AsNoTracking().FirstOrDefaultAsync(x => x.Number == number);
            return o is not null && StoreOrderEndpoints.TokenMatches(o.AccessToken, token) ? Qr(Of(o, store.Value)) : Results.NotFound();
        });
        app.MapCustomer().MapGet("/orders/{number}/upi-qr.svg", async (string number, ClaimsPrincipal user, AppDbContext db, IOptions<StoreOptions> store) =>
        {
            var uid = user.UserId();
            var o = await db.Orders.AsNoTracking().FirstOrDefaultAsync(x => x.Number == number && x.UserId == uid);
            return o is null ? Results.NotFound() : Qr(Of(o, store.Value));
        });
    }
}
