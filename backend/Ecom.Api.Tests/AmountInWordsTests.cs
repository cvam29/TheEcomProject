using Ecom.Api.Features.Invoices;

namespace Ecom.Api.Tests;

public class AmountInWordsTests
{
    [Theory]
    [InlineData("3198", "Rupees three thousand one hundred and ninety-eight only")]
    [InlineData("1180.50", "Rupees one thousand one hundred and eighty and fifty paise only")]
    [InlineData("1500000", "Rupees fifteen lakh only")]
    [InlineData("12345678.09", "Rupees one crore twenty-three lakh forty-five thousand six hundred and seventy-eight and nine paise only")]
    [InlineData("1080", "Rupees one thousand and eighty only")]
    [InlineData("100080", "Rupees one lakh and eighty only")]
    [InlineData("0.50", "Fifty paise only")]
    [InlineData("2000.00", "Rupees two thousand only")]
    [InlineData("0", "Rupees zero only")]
    public void AmountInWords_Theory(string amount, string words) =>
        Assert.Equal(words, AmountInWords.Rupees(decimal.Parse(amount)));

    [Theory]
    [InlineData("1234567", "₹12,34,567.00")]
    [InlineData("999.5", "₹999.50")]
    [InlineData("0", "₹0.00")]
    [InlineData("-1234.5", "-₹1,234.50")]
    public void IndianMoney_Format_Theory(string v, string s) =>
        Assert.Equal(s, IndianMoney.Format(decimal.Parse(v)));

    [Fact]
    public void IndiaTime_0030IstOn1April_IsNewFy()
    {
        var d = IndiaTime.Today(DateTimeOffset.Parse("2027-03-31T19:00:00Z"));
        Assert.Equal(new DateOnly(2027, 4, 1), d);
        Assert.Equal("27-28", IndiaTime.FinancialYear(d));
        Assert.Equal("26-27", IndiaTime.FinancialYear(new DateOnly(2027, 3, 31)));
    }

    [Fact]
    public void AmountInWords_AboveNumeric12_2_Throws()
    {
        Assert.StartsWith("Rupees nine hundred and ninety-nine crore", AmountInWords.Rupees(9_999_999_999.99m));
        Assert.Throws<ArgumentOutOfRangeException>(() => AmountInWords.Rupees(10_000_000_000m));
        Assert.Throws<ArgumentOutOfRangeException>(() => AmountInWords.Rupees(decimal.MaxValue));
    }
}
