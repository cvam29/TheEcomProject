using Ecom.Api.Features.Orders;

namespace Ecom.Api.Tests;

public class GstCalculatorTests
{
    [Theory]
    [InlineData("1180", "18", true, "1000.00", "90.00", "90.00", "0")]
    [InlineData("1180", "18", false, "1000.00", "0", "0", "180.00")]
    [InlineData("999.99", "5", true, "952.37", "23.81", "23.81", "0")]
    [InlineData("2351.91", "18", true, "1993.13", "179.39", "179.39", "0")]
    [InlineData("846.09", "18", true, "717.03", "64.53", "64.53", "0")]
    [InlineData("100", "0", true, "100", "0", "0", "0")]
    public void GstCalculator_ForLine_Theory(string value, string rate, bool intra, string taxable, string cgst, string sgst, string igst)
    {
        var t = GstCalculator.ForLine(decimal.Parse(value), decimal.Parse(rate), intra);
        Assert.Equal(decimal.Parse(taxable), t.Taxable);
        Assert.Equal(decimal.Parse(cgst), t.Cgst);
        Assert.Equal(decimal.Parse(sgst), t.Sgst);
        Assert.Equal(decimal.Parse(igst), t.Igst);
    }

    [Fact]
    public void GstCalculator_ForOrder_MockupOrder()
    {
        var o = GstCalculator.ForOrder([(2499m, 18m), (899m, 18m)], 200m, 0m, true, true);
        Assert.Equal(147.09m, o.Lines[0].LineDiscount);
        Assert.Equal(52.91m, o.Lines[1].LineDiscount);
        Assert.Equal(1993.13m, o.Lines[0].Tax.Taxable);
        Assert.Equal(717.03m, o.Lines[1].Tax.Taxable);
        Assert.Equal(179.39m, o.Lines[0].Tax.Cgst);
        Assert.Equal(179.39m, o.Lines[0].Tax.Sgst);
        Assert.Equal(64.53m, o.Lines[1].Tax.Cgst);
        Assert.Equal(2710.16m, o.TaxableTotal);
        Assert.Equal(243.92m, o.CgstTotal);
        Assert.Equal(243.92m, o.SgstTotal);
        Assert.Equal(0m, o.IgstTotal);
        Assert.Equal(3198.00m, o.Total);
    }

    [Fact]
    public void GstCalculator_ForOrder_RandomizedNoDrift()
    {
        var rnd = new Random(42);
        decimal[] rates = [0m, 5m, 12m, 18m, 28m];
        for (var i = 0; i < 500; i++)
        {
            var n = rnd.Next(1, 6);
            var lines = Enumerable.Range(0, n)
                .Select(_ => ((decimal)rnd.Next(1, 500000) / 100m, rates[rnd.Next(rates.Length)])).ToList();
            var sum = lines.Sum(l => l.Item1);
            var discount = Math.Round(sum * (decimal)rnd.NextDouble() * 0.9m, 2, MidpointRounding.AwayFromZero);
            var shipping = rnd.Next(0, 3) == 0 ? 0m : rnd.Next(1, 20000) / 100m;
            var intra = rnd.Next(2) == 0;

            var o = GstCalculator.ForOrder(lines, discount, shipping, intra, true);

            Assert.Equal(discount, o.Lines.Sum(l => l.LineDiscount));
            for (var j = 0; j < n; j++)
            {
                var t = o.Lines[j].Tax;
                Assert.Equal(lines[j].Item1 - o.Lines[j].LineDiscount, t.Taxable + t.Cgst + t.Sgst + t.Igst);
                Assert.Equal(t.Cgst, t.Sgst);
            }
            Assert.Equal(shipping, o.Shipping.Taxable + o.Shipping.Cgst + o.Shipping.Sgst + o.Shipping.Igst);
            Assert.Equal(o.TaxableTotal + o.CgstTotal + o.SgstTotal + o.IgstTotal, o.Total);
            Assert.Equal(sum - discount + shipping, o.Total);
            Assert.Equal(o.Lines.Sum(l => l.Tax.Taxable) + o.Shipping.Taxable, o.TaxableTotal);
        }
    }

    [Fact]
    public void ForOrder_ShippingTaxedAtMaxRate()
    {
        var o = GstCalculator.ForOrder([(100m, 5m), (100m, 18m)], 0m, 118m, false, true);
        Assert.Equal(new LineTax(100m, 0m, 0m, 18m), o.Shipping);
    }

    [Fact]
    public void ForOrder_GstDisabled_NoTax()
    {
        var o = GstCalculator.ForOrder([(2499m, 18m), (899m, 18m)], 200m, 50m, true, false);
        Assert.All(o.Lines, l => Assert.Equal(0m, l.Tax.Cgst + l.Tax.Sgst + l.Tax.Igst));
        Assert.Equal(new LineTax(50m, 0m, 0m, 0m), o.Shipping);
        Assert.Equal(3248m, o.TaxableTotal);
        Assert.Equal(3248m, o.Total);
        Assert.Equal(0m, o.CgstTotal + o.SgstTotal + o.IgstTotal);
    }

    [Fact]
    public void ForOrder_Empty_Throws() =>
        Assert.Throws<ArgumentException>(() => GstCalculator.ForOrder([], 0m, 0m, true, true));

    [Fact]
    public void ForOrder_DiscountOverTotal_Throws() =>
        Assert.Throws<ArgumentOutOfRangeException>(() => GstCalculator.ForOrder([(100m, 18m)], 100.01m, 0m, true, true));

    [Fact]
    public void ForOrder_ZeroTotalWithDiscount_Throws() =>
        Assert.Throws<ArgumentOutOfRangeException>(() => GstCalculator.ForOrder([(0m, 18m)], 1m, 0m, true, true));

    [Fact]
    public void ForOrder_ZeroTotalNoDiscount_Ok()
    {
        var o = GstCalculator.ForOrder([(0m, 18m)], 0m, 0m, true, true);
        Assert.Equal(0m, o.Total);
    }
}
