namespace Ecom.Api.Common;

/// <summary>Section <c>Tax</c>. <c>Tax__GstRates=0,5,18,40</c> (CSV) is the env-var form.</summary>
public class TaxOptions
{
    public decimal[] GstRates { get; set; } = [0, 5, 18, 40];
}
