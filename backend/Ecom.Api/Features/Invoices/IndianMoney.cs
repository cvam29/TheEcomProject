using System.Globalization;

namespace Ecom.Api.Features.Invoices;

public static class IndianMoney
{
    /// <summary>₹12,34,567.00 (last three digits, then pairs). No culture data needed.</summary>
    public static string Format(decimal amount)
    {
        var s = Math.Round(Math.Abs(amount), 2, MidpointRounding.AwayFromZero).ToString("0.00", CultureInfo.InvariantCulture);
        var dot = s.IndexOf('.');
        var whole = s[..dot];
        var grouped = whole.Length <= 3 ? whole : GroupPairs(whole[..^3]) + "," + whole[^3..];
        return (amount < 0 && s != "0.00" ? "-" : "") + "₹" + grouped + s[dot..];
    }

    static string GroupPairs(string head)
    {
        var parts = new List<string>();
        for (var end = head.Length; end > 0; end -= 2) parts.Insert(0, head[Math.Max(0, end - 2)..end]);
        return string.Join(',', parts);
    }
}
