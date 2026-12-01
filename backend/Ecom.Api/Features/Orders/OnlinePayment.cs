using System.Globalization;
using System.Security.Cryptography;
using System.Text.RegularExpressions;
using Ecom.Api.Data;

namespace Ecom.Api.Features.Orders;

public record CardInput(string? CardNumber, string? Expiry, string? Cvc, string? Name);

/// <summary>
/// The test card charged at checkout for an Online order, standing in for a real gateway: no money moves, the card is checked
/// for shape only, and a number ending 0002 is declined. Only the last 4 digits are kept; the full number and the CVC never are.
/// </summary>
public static partial class OnlinePayment
{
    public const string Method = "Online";
    private const string DeclinedEnding = "0002";

    /// <summary>Adds a 400 message per bad field, keyed <c>card.&lt;field&gt;</c> (or <c>card</c> when there is none).</summary>
    public static void Validate(CardInput? card, Dictionary<string, string[]> errors)
    {
        if (card is null)
        {
            errors["card"] = ["Enter your card details"];
            return;
        }
        if (!CardPattern().IsMatch(Digits(card))) errors["card.cardNumber"] = ["Enter a card number of 12 to 19 digits"];
        if (!NotExpired(card.Expiry)) errors["card.expiry"] = ["Enter the expiry date as MM/YY. It can't have passed"];
        if (!CvcPattern().IsMatch(card.Cvc ?? "")) errors["card.cvc"] = ["Enter the 3 or 4 digit security code"];
        if (string.IsNullOrWhiteSpace(card.Name) || card.Name.Length > 100) errors["card.name"] = ["Enter the name on the card"];
    }

    public static bool IsDeclined(CardInput card) => Digits(card).EndsWith(DeclinedEnding);

    /// <summary>The successful charge of <paramref name="amount"/> as the order's payment row.</summary>
    public static OrderPayment Charge(Order o, CardInput card, decimal amount, Guid? byUserId) => new()
    {
        OrderId = o.Id, Kind = PaymentKind.Payment, Method = Method, Amount = amount, Result = PaymentResult.Successful, RecordedByUserId = byUserId,
        Reference = $"TEST-{Convert.ToHexStringLower(RandomNumberGenerator.GetBytes(6))} card ••••{Digits(card)[^4..]}",
    };

    private static string Digits(CardInput card) => (card.CardNumber ?? "").Replace(" ", "");

    /// <summary>MM/YY, valid through the last day of that month.</summary>
    private static bool NotExpired(string? expiry) =>
        DateOnly.TryParseExact(expiry, "MM/yy", CultureInfo.InvariantCulture, DateTimeStyles.None, out var month)
        && month.AddMonths(1) > DateOnly.FromDateTime(DateTime.UtcNow);

    [GeneratedRegex("^[0-9]{12,19}$")]
    private static partial Regex CardPattern();

    [GeneratedRegex("^[0-9]{3,4}$")]
    private static partial Regex CvcPattern();
}
