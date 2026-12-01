using System.Globalization;
using System.Security.Cryptography;
using System.Text.RegularExpressions;
using Ecom.Api.Common;
using Ecom.Api.Data;
using Ecom.Api.Features.Emails;
using Ecom.Api.Features.Invoices;
using Microsoft.EntityFrameworkCore;

namespace Ecom.Api.Features.Orders;

public record PayRequest(string? CardNumber, string? Expiry, string? Cvc, string? Name);

/// <summary>
/// The test card payment for an Online order, standing in for a real gateway: no money moves, the card is checked for shape
/// only, and a number ending 0002 is declined. Only the last 4 digits are kept; the full number and the CVC are never stored.
/// </summary>
public static partial class OnlinePayment
{
    public const string Method = "Online";
    private const string DeclinedEnding = "0002";

    /// <summary>
    /// Pays the whole balance due with one payment row (a Failed one for the decline card, kept like a staff-recorded failure), the
    /// "Payment received"/"Payment failed" event, and the order row saved under its xmin so two payments can't both pass the checks.
    /// </summary>
    internal static async Task<IResult> PayAsync(AppDbContext db, Order o, PayRequest req, Guid? byUserId, StoreOptions store, Emails.Emails emails)
    {
        var errors = new Dictionary<string, string[]>();
        var card = (req.CardNumber ?? "").Replace(" ", "");
        if (!CardPattern().IsMatch(card)) errors["cardNumber"] = ["Enter a card number of 12 to 19 digits"];
        if (!NotExpired(req.Expiry)) errors["expiry"] = ["Enter the expiry date as MM/YY. It can't have passed"];
        if (!CvcPattern().IsMatch(req.Cvc ?? "")) errors["cvc"] = ["Enter the 3 or 4 digit security code"];
        if (string.IsNullOrWhiteSpace(req.Name) || req.Name.Length > 100) errors["name"] = ["Enter the name on the card"];
        if (errors.Count > 0) return Results.ValidationProblem(errors);

        if (o.PaymentMethod != Method) return Problems.Conflict("not_online", "This order isn't paid online");
        if (o.Status == OrderStatus.Cancelled) return Problems.Conflict("invalid_transition", "This order was cancelled, so there is nothing to pay");
        var due = OrderMoney.BalanceDue(o);
        if (due <= 0) return Problems.Conflict("already_paid", "This order is already paid");

        var declined = card.EndsWith(DeclinedEnding);
        var reference = $"TEST-{Convert.ToHexStringLower(RandomNumberGenerator.GetBytes(6))} card ••••{card[^4..]}";
        var rows = await db.OrderPayments.Where(p => p.OrderId == o.Id).ToListAsync();
        var row = new OrderPayment
        {
            OrderId = o.Id, Kind = PaymentKind.Payment, Method = Method, Amount = due, Reference = reference, RecordedByUserId = byUserId,
            Result = declined ? PaymentResult.Failed : PaymentResult.Successful,
        };
        db.OrderPayments.Add(row);
        rows.Add(row);
        OrderMoney.Recalculate(o, rows);
        OrderEvents.Add(db, o, OrderEventKind.Payment,
            $"Payment {(declined ? "failed" : "received")}: {IndianMoney.Format(due)} by {Method} (ref {reference})", byUserId);
        db.Entry(o).Property(x => x.PaymentStatus).IsModified = true; // writes the order row even for a decline, so its xmin is checked
        try { await db.SaveChangesAsync(); }
        catch (DbUpdateConcurrencyException)
        {
            return Problems.Conflict("concurrency", "This order changed at the same time. Reload it and try again.");
        }

        if (declined)
            return Results.Problem(statusCode: StatusCodes.Status402PaymentRequired, title: "Your card was declined. Try another card",
                extensions: new Dictionary<string, object?> { ["code"] = "payment_declined" });
        await emails.OrderAsync(EmailKeys.PaymentReceived, o, due);
        return Results.Ok(StoreOrderEndpoints.Detail(o) with { UpiLink = UpiLink.Of(o, store), Invoice = await InvoiceEndpoints.RefAsync(db, o.Id) });
    }

    /// <summary>MM/YY, valid through the last day of that month.</summary>
    private static bool NotExpired(string? expiry) =>
        DateOnly.TryParseExact(expiry, "MM/yy", CultureInfo.InvariantCulture, DateTimeStyles.None, out var month)
        && month.AddMonths(1) > DateOnly.FromDateTime(DateTime.UtcNow);

    [GeneratedRegex("^[0-9]{12,19}$")]
    private static partial Regex CardPattern();

    [GeneratedRegex("^[0-9]{3,4}$")]
    private static partial Regex CvcPattern();
}
