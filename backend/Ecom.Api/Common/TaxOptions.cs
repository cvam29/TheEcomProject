using System.Text.RegularExpressions;

namespace Ecom.Api.Common;

/// <summary>Section <c>Tax</c>. <c>Tax__GstRates=0,5,18,40</c> (CSV) is the env-var form.</summary>
public partial class TaxOptions
{
    public decimal[] GstRates { get; set; } = [0, 5, 18, 40];
    /// <summary>Tax invoices and receipts share this series.</summary>
    public string InvoicePrefix { get; set; } = "INV";
    public string CreditNotePrefix { get; set; } = "CN";

    /// <summary>
    /// A number is <c>{prefix}{yy-yy}-{000000}</c> = prefix + 12 characters, and GST allows at most 16, so a prefix is 1–4 letters, digits or '-'.
    /// The two series must differ, or credit notes would take invoice numbers.
    /// </summary>
    public bool PrefixesValid() =>
        Prefix().IsMatch(InvoicePrefix) && Prefix().IsMatch(CreditNotePrefix) && !string.Equals(InvoicePrefix, CreditNotePrefix, StringComparison.OrdinalIgnoreCase);

    [GeneratedRegex("^[A-Za-z0-9-]{1,4}$")]
    private static partial Regex Prefix();
}
