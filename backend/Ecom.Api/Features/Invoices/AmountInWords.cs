namespace Ecom.Api.Features.Invoices;

public static class AmountInWords
{
    static readonly string[] Small =
    ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve",
     "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen"];
    static readonly string[] Tens = ["", "", "twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety"];

    /// <summary>Indian numbering (thousand, lakh, crore) with paise, e.g. "Rupees one lakh and eighty only".</summary>
    public static string Rupees(decimal amount)
    {
        if (amount is < 0 or > 9_999_999_999.99m) throw new ArgumentOutOfRangeException(nameof(amount), "Amount must be between 0 and 9,999,999,999.99 (numeric(12,2)).");
        var total = (long)Math.Round(amount * 100m, MidpointRounding.AwayFromZero);
        var rupees = total / 100;
        var paise = (int)(total % 100);
        if (paise == 0) return $"Rupees {Words(rupees)} only";
        if (rupees == 0) return Cap($"{Below100(paise)} paise only");
        return $"Rupees {Words(rupees)} and {Below100(paise)} paise only";
    }

    static string Cap(string s) => char.ToUpperInvariant(s[0]) + s[1..];

    static string Below100(int n) =>
        n < 20 ? Small[n] : Tens[n / 10] + (n % 10 == 0 ? "" : "-" + Small[n % 10]);

    static string Words(long n)
    {
        if (n == 0) return "zero";
        var parts = new List<string>();
        void Group(long v, string unit) { if (v > 0) parts.Add($"{Words(v)} {unit}"); }
        Group(n / 10_000_000, "crore");
        Group(n / 100_000 % 100, "lakh");
        Group(n / 1000 % 100, "thousand");
        var rest = (int)(n % 1000);
        var h = rest / 100;
        var b = rest % 100;
        if (h > 0) parts.Add($"{Small[h]} hundred" + (b > 0 ? $" and {Below100(b)}" : ""));
        else if (b > 0) parts.Add(parts.Count > 0 ? $"and {Below100(b)}" : Below100(b));
        return string.Join(' ', parts);
    }
}
