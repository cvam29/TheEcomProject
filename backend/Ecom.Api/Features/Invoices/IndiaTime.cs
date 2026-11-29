namespace Ecom.Api.Features.Invoices;

/// <summary>Fixed UTC+05:30 (no tzdata in the chiseled image). Financial year runs 1 Apr to 31 Mar.</summary>
public static class IndiaTime
{
    static readonly TimeSpan Ist = new(5, 30, 0);

    public static DateOnly Today(DateTimeOffset now) => DateOnly.FromDateTime(now.ToOffset(Ist).DateTime);

    /// <summary>"26-27" for 1 Apr 2026 to 31 Mar 2027.</summary>
    public static string FinancialYear(DateOnly d)
    {
        var start = d.Month >= 4 ? d.Year : d.Year - 1;
        return $"{start % 100:D2}-{(start + 1) % 100:D2}";
    }
}
