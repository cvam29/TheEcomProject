namespace Ecom.Api.Features.Orders;

public record LineTax(decimal Taxable, decimal Cgst, decimal Sgst, decimal Igst);

public record OrderLineTax(decimal LineDiscount, LineTax Tax);

public record OrderTax(
    IReadOnlyList<OrderLineTax> Lines, LineTax Shipping,
    decimal TaxableTotal, decimal CgstTotal, decimal SgstTotal, decimal IgstTotal, decimal Total);

/// <summary>Pure GST maths (spec §7.7). Prices include GST; decimal only; rounding is to the paisa, AwayFromZero.</summary>
public static class GstCalculator
{
    static decimal R(decimal x) => Math.Round(x, 2, MidpointRounding.AwayFromZero);

    /// <summary>
    /// tax = value - round(value / (1 + rate/100)). Intra-state: Cgst = Sgst = round(tax/2), Taxable = value - Cgst - Sgst
    /// (any odd paisa lands in Taxable). Inter-state: Igst = tax, Taxable = value - Igst. Always sums to <paramref name="value"/>.
    /// </summary>
    public static LineTax ForLine(decimal value, decimal rate, bool intraState)
    {
        if (value < 0) throw new ArgumentOutOfRangeException(nameof(value), "Value cannot be negative.");
        if (rate < 0) throw new ArgumentOutOfRangeException(nameof(rate), "Rate cannot be negative.");
        var tax = value - R(value / (1 + rate / 100m));
        if (!intraState) return new LineTax(value - tax, 0m, 0m, tax);
        var half = R(tax / 2m);
        return new LineTax(value - half - half, half, half, 0m);
    }

    /// <summary>
    /// Spreads <paramref name="discount"/> over the lines pro rata to LineTotal (rounded; the last line takes the remainder),
    /// then taxes each discounted line and shipping with <see cref="ForLine"/>. Shipping uses the max line rate.
    /// Rounding can push the last line's remainder outside [0, its LineTotal] (near-100% discounts, a tiny or free last line);
    /// the excess then moves to the line before it, and so on, so every share stays in [0, LineTotal] and they still sum exactly.
    /// Decisions:
    /// a negative LineTotal or rate throws ArgumentOutOfRangeException;
    /// empty <paramref name="lines"/> throws ArgumentException;
    /// negative discount, or discount greater than the sum of LineTotal (including sum 0 with discount &gt; 0), throws ArgumentOutOfRangeException;
    /// negative shipping throws ArgumentOutOfRangeException;
    /// gstEnabled=false gives all-zero tax with Taxable = value (line, shipping and totals);
    /// zero shipping gives an all-zero shipping LineTax;
    /// Total = sum of discounted lines + shipping, so it equals Taxable + Cgst + Sgst + Igst totals exactly.
    /// </summary>
    /// <summary>Shipping (SAC 9965) is taxed at the order's highest line rate (spec §7.7). The invoice prints the same rule.</summary>
    public static decimal ShippingRate(IEnumerable<decimal> lineRates) => lineRates.Max();

    public static OrderTax ForOrder(IReadOnlyList<(decimal LineTotal, decimal Rate)> lines,
        decimal discount, decimal shipping, bool intraState, bool gstEnabled)
    {
        if (lines.Count == 0) throw new ArgumentException("At least one line is required.", nameof(lines));
        if (shipping < 0) throw new ArgumentOutOfRangeException(nameof(shipping));
        if (lines.Any(l => l.LineTotal < 0 || l.Rate < 0)) throw new ArgumentOutOfRangeException(nameof(lines), "Line totals and rates cannot be negative.");
        var sum = lines.Sum(l => l.LineTotal);
        if (discount < 0 || discount > sum) throw new ArgumentOutOfRangeException(nameof(discount), "Discount must be between 0 and the sum of line totals.");

        LineTax Tax(decimal v, decimal rate) =>
            gstEnabled ? ForLine(v, rate, intraState) : new LineTax(v, 0m, 0m, 0m);

        var shares = new decimal[lines.Count];
        for (var i = 0; i < lines.Count - 1; i++) shares[i] = discount == 0 ? 0m : R(discount * lines[i].LineTotal / sum);
        shares[^1] = discount - shares[..^1].Sum();
        for (var i = lines.Count - 1; i > 0; i--)
        {
            var excess = shares[i] > lines[i].LineTotal ? shares[i] - lines[i].LineTotal : Math.Min(shares[i], 0m);
            shares[i] -= excess;
            shares[i - 1] += excess;
        }
        var result = lines.Select((l, i) => new OrderLineTax(shares[i], Tax(l.LineTotal - shares[i], l.Rate))).ToList();
        var ship = Tax(shipping, ShippingRate(lines.Select(l => l.Rate)));
        var all = result.Select(l => l.Tax).Append(ship).ToList();
        return new OrderTax(result, ship,
            all.Sum(t => t.Taxable), all.Sum(t => t.Cgst), all.Sum(t => t.Sgst), all.Sum(t => t.Igst),
            sum - discount + shipping);
    }
}
