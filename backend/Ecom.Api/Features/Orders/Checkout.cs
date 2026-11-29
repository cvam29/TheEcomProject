using System.Text.Json.Nodes;
using Ecom.Api.Common;
using Ecom.Api.Data;
using Ecom.Api.Features.Discounts;
using Microsoft.EntityFrameworkCore;

namespace Ecom.Api.Features.Orders;

public record QuoteLine(Guid VariantId, int Qty);
public record QuoteRequest(List<QuoteLine>? Lines, string? DiscountCode, string? StateCode);
public record QuotedLine(Guid VariantId, Guid ProductId, string ProductName, string VariantName, string Sku, decimal UnitPrice, int Qty, decimal LineTotal);
/// <summary>Code is not_found | inactive | out_of_stock | insufficient_stock.</summary>
public record LineError(Guid VariantId, string Code);
public record QuoteTax(decimal TaxableTotal, decimal CgstTotal, decimal SgstTotal, decimal IgstTotal);
public record Quote(List<QuotedLine> Lines, decimal Subtotal, string? DiscountCode, decimal DiscountTotal, string? DiscountError,
    decimal ShippingTotal, decimal Total, QuoteTax? Tax, List<LineError> Errors);

/// <summary>
/// A quote plus what placing the order needs: per-line HSN, rate, product slug, first image and variant options (parallel to
/// Quote.Lines; the last three are the order line's snapshot), the discount row and the GST split.
/// </summary>
public record Priced(Quote Quote, string?[] HsnCodes, decimal[] Rates, Guid? DiscountId, OrderTax? Tax, string[] Slugs, string?[] Images, JsonObject[] Options);

/// <summary>Server-side pricing (spec §7.2 "Pricing": storefronts never send prices). Used by the quote and, inside the order transaction, by place-order.</summary>
public static class Checkout
{
    public const decimal MaxMoney = 9_999_999_999.99m; // numeric(12,2)
    public const int MaxLines = 100;
    public const int MaxQty = 10_000;

    /// <summary>True when any amount would overflow numeric(12,2): the subtotal, the total or a line (quote and place-order give 400 lines).</summary>
    public static bool TooLarge(Quote q) => q.Subtotal > MaxMoney || q.Total > MaxMoney || q.Lines.Any(l => l.LineTotal > MaxMoney);

    /// <summary>Shape check shared by quote and place-order; null when fine.</summary>
    public static string? LinesError(List<QuoteLine>? lines, bool required) =>
        lines is null || lines.Count == 0 ? (required ? "Add at least one item" : null)
        : lines.Count > MaxLines ? $"At most {MaxLines} lines"
        : lines.Any(l => l.Qty is < 1 or > MaxQty) ? $"Quantities must be between 1 and {MaxQty}"
        : null;

    /// <summary>
    /// Prices <paramref name="lines"/> from the database (repeated variants are merged, first position kept). A line that can't be
    /// sold goes to Errors and is left out of the totals. Shipping: Subtotal − Discount ≥ FreeShippingOver ? 0 : FlatShipping
    /// (FreeShippingOver 0 disables free shipping; an empty cart ships free). Tax only when <paramref name="stateCode"/> is given.
    /// </summary>
    public static async Task<Priced> PriceAsync(AppDbContext db, IReadOnlyList<QuoteLine> lines, string? discountCode, string? stateCode,
        StoreOptions store, DateTimeOffset now)
    {
        var merged = lines.GroupBy(l => l.VariantId).Select(g => new QuoteLine(g.Key, g.Sum(x => x.Qty))).ToList();
        var ids = merged.Select(l => l.VariantId).ToList();
        var rows = await db.ProductVariants.AsNoTracking().Where(v => ids.Contains(v.Id))
            .Join(db.Products, v => v.ProductId, p => p.Id, (v, p) => new { Variant = v, p.Name, p.Status, p.HsnCode, p.GstRate, p.Slug, p.Images })
            .ToDictionaryAsync(x => x.Variant.Id);

        var quoted = new List<QuotedLine>();
        var hsn = new List<string?>();
        var rates = new List<decimal>();
        var slugs = new List<string>();
        var images = new List<string?>();
        var options = new List<JsonObject>();
        var errors = new List<LineError>();
        foreach (var l in merged)
        {
            if (!rows.TryGetValue(l.VariantId, out var r)) { errors.Add(new(l.VariantId, "not_found")); continue; }
            var v = r.Variant;
            if (r.Status != ProductStatus.Active) { errors.Add(new(l.VariantId, "inactive")); continue; }
            if (v.TrackInventory && v.Stock <= 0) { errors.Add(new(l.VariantId, "out_of_stock")); continue; }
            if (v.TrackInventory && v.Stock < l.Qty) { errors.Add(new(l.VariantId, "insufficient_stock")); continue; }
            quoted.Add(new(v.Id, v.ProductId, r.Name, v.Name, v.Sku, v.Price, l.Qty, v.Price * l.Qty));
            hsn.Add(r.HsnCode);
            rates.Add(r.GstRate);
            slugs.Add(r.Slug);
            images.Add(r.Images.FirstOrDefault());
            options.Add(v.Options);
        }
        var subtotal = quoted.Sum(l => l.LineTotal);

        string? code = null, discountError = null;
        Guid? discountId = null;
        var discount = 0m;
        if (!string.IsNullOrWhiteSpace(discountCode))
        {
            code = discountCode.Trim().ToUpperInvariant(); // codes are stored upper-case (M6)
            var d = await db.Discounts.AsNoTracking().FirstOrDefaultAsync(x => x.Code == code);
            var result = DiscountRules.Evaluate(d, subtotal, now);
            if (result.Valid) { discount = result.Amount; discountId = d!.Id; }
            else discountError = result.Error;
        }

        var shipping = quoted.Count == 0 || (store.FreeShippingOver > 0 && subtotal - discount >= store.FreeShippingOver) ? 0m : store.FlatShipping;
        OrderTax? tax = null;
        if (stateCode is not null && quoted.Count > 0)
            tax = GstCalculator.ForOrder(quoted.Select((l, i) => (l.LineTotal, rates[i])).ToList(), discount, shipping,
                intraState: stateCode == store.StateCode, gstEnabled: store.Gstin is not null);
        var quoteTax = stateCode is null ? null
            : tax is null ? new QuoteTax(0m, 0m, 0m, 0m)
            : new QuoteTax(tax.TaxableTotal, tax.CgstTotal, tax.SgstTotal, tax.IgstTotal);

        var quote = new Quote(quoted, subtotal, code, discount, discountError, shipping, subtotal - discount + shipping, quoteTax, errors);
        return new Priced(quote, hsn.ToArray(), rates.ToArray(), discountId, tax, slugs.ToArray(), images.ToArray(), options.ToArray());
    }
}
